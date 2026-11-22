"""A local NG is trusted only by the one certificate it publishes; the check itself always stays on."""

from __future__ import annotations

import os
import shutil
import ssl
import subprocess
import tempfile
import threading
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import httpx
import pytest

from pyxbotagent.ngclient import NgHttpClient, NgHttpError
from pyxbotagent.ngclient.tls import CertificateUnavailable, pinned_context

CERTIFICATES = ("ng.crt", "ng.key", "other.crt", "ca.crt", "leaf.crt")
LEAF_EXTENSIONS = ("basicConstraints=CA:FALSE\nkeyUsage=digitalSignature,keyEncipherment\n"
                   "subjectAltName=DNS:ng.test\n")


def _openssl(folder: Path, *args: str) -> None:
    subprocess.run(["openssl", *args], cwd=folder, check=True, capture_output=True)


def _self_signed(folder: Path, name: str, subject: str) -> None:
    _openssl(folder, "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "36500", "-subj", subject,
             "-keyout", f"{name}.key", "-out", f"{name}.crt")


def _certificates(folder: Path) -> Path:
    """The test certificates, made with openssl when missing; they are kept out of git."""
    if all((folder / name).is_file() for name in CERTIFICATES):
        return folder
    if shutil.which("openssl") is None:
        pytest.skip("the test certificates are missing and openssl is not installed", allow_module_level=True)
    with tempfile.TemporaryDirectory() as scratch:
        work = Path(scratch)
        _self_signed(work, "ng", "/CN=localhost")
        # the re-read test swaps in a certificate of the very same length
        for _ in range(20):
            _self_signed(work, "other", "/CN=localhost")
            if (work / "other.crt").stat().st_size == (work / "ng.crt").stat().st_size:
                break
        _self_signed(work, "ca", "/CN=XorMon test CA")
        (work / "leaf.ext").write_text(LEAF_EXTENSIONS)
        _openssl(work, "req", "-new", "-key", "ng.key", "-subj", "/CN=ng.test", "-out", "leaf.csr")
        _openssl(work, "x509", "-req", "-in", "leaf.csr", "-CA", "ca.crt", "-CAkey", "ca.key", "-set_serial", "2",
                 "-days", "36500", "-extfile", "leaf.ext", "-out", "leaf.crt")
        folder.mkdir(parents=True, exist_ok=True)
        for name in CERTIFICATES:
            shutil.copyfile(work / name, folder / name)
    return folder


TLS = _certificates(Path(__file__).resolve().parents[1] / "fixtures" / "tls")
KEY = "k3y-that-must-never-leak-0123456789"
PATH = "architecture/classes"


class _PublicApi(BaseHTTPRequestHandler):
    def do_GET(self) -> None:
        body = b'{"statusCode": 200, "data": {"ok": true}}'
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args) -> None:
        pass


@contextmanager
def _serving(certfile: Path, keyfile: Path):
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(certfile, keyfile)
    server = ThreadingHTTPServer(("127.0.0.1", 0), _PublicApi)
    server.socket = context.wrap_socket(server.socket, server_side=True)
    thread = threading.Thread(target=server.serve_forever, kwargs={"poll_interval": 0.05}, daemon=True)
    thread.start()
    try:
        yield f"https://127.0.0.1:{server.server_address[1]}"
    finally:
        server.shutdown()
        server.server_close()


@pytest.fixture(scope="module")
def ng():
    with _serving(TLS / "ng.crt", TLS / "ng.key") as url:
        yield url


@pytest.fixture(scope="module")
def ng_with_chain(tmp_path_factory):
    chain = tmp_path_factory.mktemp("chain") / "ng-https.crt"
    chain.write_text((TLS / "leaf.crt").read_text() + (TLS / "ca.crt").read_text())
    with _serving(chain, TLS / "ng.key") as url:
        yield url, chain


def _published(tmp_path: Path, *names: str) -> str:
    path = tmp_path / "ng-https.crt"
    path.write_text("".join((TLS / name).read_text() for name in names))
    return str(path)


def test_the_certificate_ng_serves_is_trusted(ng, tmp_path):
    pin = _published(tmp_path, "ng.crt")
    with NgHttpClient(ng, KEY, ca_file=pin) as client:
        assert client.get(PATH) == {"ok": True}
    context = pinned_context(pin)
    assert context.verify_mode == ssl.CERT_REQUIRED and not context.check_hostname


def test_a_certificate_a_ca_issued_is_its_own_anchor(ng_with_chain):
    url, published = ng_with_chain  # the certificate first, then the CA that issued it
    with NgHttpClient(url, KEY, ca_file=str(published)) as client:
        assert client.get(PATH) == {"ok": True}


def test_any_other_certificate_is_refused_even_under_the_same_name(ng, tmp_path):
    pin = _published(tmp_path, "other.crt")
    with NgHttpClient(ng, KEY, ca_file=pin) as client, pytest.raises(NgHttpError) as failed:
        client.get(PATH)
    assert (failed.value.kind, failed.value.status, failed.value.not_sent) == ("connection", None, True)
    with httpx.Client(verify=pinned_context(pin)) as raw, pytest.raises(httpx.ConnectError,
                                                                        match="CERTIFICATE_VERIFY_FAILED"):
        raw.get(f"{ng}/api/public/v1/{PATH}")


def test_only_the_first_certificate_of_the_file_counts(ng, tmp_path):
    with NgHttpClient(ng, KEY, ca_file=_published(tmp_path, "other.crt", "ng.crt")) as client:
        with pytest.raises(NgHttpError) as failed:
            client.get(PATH)
    assert failed.value.kind == "connection"


def test_the_file_is_read_when_the_first_call_goes_out(ng, tmp_path, caplog):
    pin = tmp_path / "ng-https.crt"
    with NgHttpClient(ng, KEY, ca_file=str(pin)) as client:  # the agent may start before NG publishes it
        with pytest.raises(NgHttpError) as failed:
            client.get(PATH)
        assert (failed.value.kind, failed.value.status, failed.value.not_sent) == ("connection", None, True)
        assert "NG has not published its certificate yet" in failed.value.body
        assert "NG has not published its certificate yet" in caplog.text
        assert failed.value.refusal().code == "ng_error"

        shutil.copyfile(TLS / "ng.crt", pin)
        assert client.get(PATH) == {"ok": True}


def test_a_file_that_holds_no_usable_certificate_is_a_clear_error(tmp_path):
    key_only = tmp_path / "key-only.pem"
    key_only.write_text((TLS / "ng.key").read_text())
    with pytest.raises(CertificateUnavailable, match="holds no certificate"):
        pinned_context(str(key_only))

    broken = tmp_path / "broken.crt"
    broken.write_text("-----BEGIN CERTIFICATE-----\nnot base64 at all\n-----END CERTIFICATE-----\n")
    with pytest.raises(CertificateUnavailable, match="cannot be read"):
        pinned_context(str(broken))

    with pytest.raises(CertificateUnavailable, match="cannot be read"):
        pinned_context(str(tmp_path))


def test_the_file_is_read_again_only_when_ng_replaces_it(tmp_path):
    pin = _published(tmp_path, "ng.crt")
    first = pinned_context(pin)
    assert pinned_context(pin) is first

    # NG publishes by a rename; other.crt is exactly as long as ng.crt and may carry the same time
    renamed = tmp_path / "next.crt"
    renamed.write_text((TLS / "other.crt").read_text())
    os.replace(renamed, pin)
    assert pinned_context(pin) is not first


def test_the_insecure_switch_still_skips_the_check_and_ignores_the_file(ng, tmp_path):
    with NgHttpClient(ng, KEY, insecure=True, ca_file=str(tmp_path / "missing.crt")) as client:
        assert client.ca_file == ""
        assert client.get(PATH) == {"ok": True}

    # without either, a self-signed NG is refused as it always was
    with NgHttpClient(ng, KEY) as client, pytest.raises(NgHttpError) as failed:
        client.get(PATH)
    assert failed.value.kind == "connection"
