"""
Analyzer API. Main communication point is controller module.

Based on venv capability start HTTP server
- v1 - only prediction, native HTTPServer
- v2 - prediction, anomaly detection - uvicorn + FastAPI

"""
import socket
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

    if not is_port_open(HOST, PORT):
        print(f'Address {HOST}:{PORT} is already in use.')
        time.sleep(60)
    else:
        if is_v2_capable():
            print("Starting analyzer_service_v2")
            import uvicorn
            uvicorn.run(
                "analyzer_service_v2:app",
                host=HOST,
                port=PORT,
                reload=False,
                workers=WORKERS,
                #limit_concurrency=CONCURRENCY_LIMIT,
                #limit_max_requests=10
            )
        else:
            import analyzer_service_v1
            analyzer_service_v1.run(HOST, PORT)
