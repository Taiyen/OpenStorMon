"""
Analyzer API. Main communication point is controller module.

Based on venv capability start HTTP server
- v1 - only prediction, native HTTPServer
- v2 - prediction, anomaly detection - uvicorn + FastAPI

"""
import socket
import sys
import traceback
import time
import configparser

Config = configparser.ConfigParser()
Config.read('analyzer.ini')

HOST = Config.get('API', 'Host')
PORT = Config.getint('API', 'Port')
WORKERS = Config.getint('API', 'Workers')
CONCURRENCY_LIMIT = Config.getint('API', 'ConcurrencyLimit')

def is_port_open(_host, _port):
    sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    sock.settimeout(2)
    result = sock.connect_ex((_host,_port))
    if result == 0:
        return False
    return True

def is_v2_capable():
    v2_capable = False
    try:
        import check_requirements
        v2_capable = check_requirements.is_v2_capable()
    except Exception:
        traceback.print_exc()
        v2_capable = False
    finally:
        return v2_capable


if __name__ == '__main__':

    # a previous instance may still be releasing the port after restart - wait for it
    # instead of giving up right away
    PORT_WAIT_SECONDS = 60
    waited = 0
    while not is_port_open(HOST, PORT) and waited < PORT_WAIT_SECONDS:
        if waited == 0:
            print(f'Address {HOST}:{PORT} is in use, waiting up to {PORT_WAIT_SECONDS}s for it to be released.', flush=True)
        time.sleep(2)
        waited += 2

    if not is_port_open(HOST, PORT):
        print(f'Address {HOST}:{PORT} is already in use.', flush=True)
        sys.exit(1)
    else:
        if is_v2_capable():
            print("Starting analyzer_service_v2")
            import inspect
            import uvicorn
            extra_options = {}
            # exit well within the process manager's 10 s SIGTERM->SIGKILL window
            # (option exists since uvicorn 0.21 - older installs keep the default)
            if 'timeout_graceful_shutdown' in inspect.signature(uvicorn.Config.__init__).parameters:
                extra_options['timeout_graceful_shutdown'] = 5
            uvicorn.run(
                "analyzer_service_v2:app",
                host=HOST,
                port=PORT,
                reload=False,
                workers=WORKERS,
                **extra_options,
                #limit_concurrency=CONCURRENCY_LIMIT,
                #limit_max_requests=10
            )
        else:
            import analyzer_service_v1
            analyzer_service_v1.run(HOST, PORT)
