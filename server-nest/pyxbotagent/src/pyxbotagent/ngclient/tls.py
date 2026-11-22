"""Trusting exactly the certificate NG serves, from the file NG publishes it to (PYXBOT_AGENT_NG_CA_FILE)."""

from __future__ import annotations

import os
import re
import ssl
import threading

_CERTIFICATE = re.compile(r"-----BEGIN CERTIFICATE-----.+?-----END CERTIFICATE-----", re.S)
_lock = threading.Lock()
_contexts: dict[str, tuple[tuple[int, int, int], ssl.SSLContext]] = {}


class CertificateUnavailable(Exception):
    """The file is missing, cannot be read, or holds no usable certificate."""


def pinned_context(ca_file: str) -> ssl.SSLContext:
    """A client context that trusts the first certificate in `ca_file` and nothing else."""
    path = os.path.expanduser(ca_file)
    try:
        stamp = _stamp(os.stat(path))
        with _lock:
            known = _contexts.get(path)
        if known is not None and known[0] == stamp:
            return known[1]
        with open(path, "rb") as handle:
            stamp = _stamp(os.fstat(handle.fileno()))
            pem = handle.read().decode("ascii", "replace")
    except FileNotFoundError:
        raise CertificateUnavailable(f"NG has not published its certificate yet ({path} does not exist)") from None
    except OSError as exc:
        raise CertificateUnavailable(f"NG's certificate cannot be read from {path} ({exc.strerror})") from None
    first = _CERTIFICATE.search(pem)
    if first is None:
        raise CertificateUnavailable(f"{path} holds no certificate")
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
    try:
        context.load_verify_locations(cadata=first.group(0))
    except ssl.SSLError:
        raise CertificateUnavailable(f"the certificate in {path} cannot be read") from None
    # pinned like DANE-EE: this exact certificate is the anchor, so names are not compared (we dial 127.0.0.1)
    context.verify_flags |= ssl.VERIFY_X509_PARTIAL_CHAIN
    context.check_hostname = False
    with _lock:
        _contexts[path] = (stamp, context)
    return context


def _stamp(stat: os.stat_result) -> tuple[int, int, int]:
    # NG replaces the file by a rename, so a new inode alone already tells a new certificate
    return stat.st_ino, stat.st_mtime_ns, stat.st_size


__all__ = ["CertificateUnavailable", "pinned_context"]
