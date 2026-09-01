"""
Prediction service based on http.server

"""
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import urlparse, parse_qs
import socket
import traceback

import measure.timing as timing
import sys
import json
import time

import controller_prediction
from dto.prediction import PredictionRequest, PredictionRequests


class GetHandler(BaseHTTPRequestHandler):

    def do_GET(self):
        message = 'Analyzer service'
        fields = parse_qs(urlparse(self.path).query)
        path = urlparse(self.path).path

        if path == '/analyzer/detectionCapabilityCheck':
            # This service does does not support anomaly detection
            service_status_response = {
                "status": 0,
                "message": "Analyzer is not capable of detection.",
            }
            self.send_response(200)
            self.send_header("Content-type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps(service_status_response).encode("utf-8"))
            return

        self.send_response(200)
        self.end_headers()
        self.wfile.write(message.encode("utf-8"))
        return

    def do_POST(self):
        print("-----------------------------------------------------------------------")
        print("                              NEW REQUEST                              ")
        print("-----------------------------------------------------------------------")
        print(f"Received request: ")
        if (len(self.requestline)<=500):
            print(self.requestline)
        else:
            print("Large => head:")
            print(self.requestline[:500])
        print(f"Received path:    {self.path}")

        action = ""
        response  = {}
        resp_code = 200

        content_len = int(self.headers.get('Content-Length'))
        post_body = self.rfile.read(content_len).decode()

        fields = parse_qs(urlparse(self.path).query)
        if 'action' in fields.keys():
            action = fields['action'][0]
        else:
            action = ""
            resp_code = 422

        # TODO: proper returns
        print(f'Received action: {action}')
        print(f"Post body - size: {sys.getsizeof(post_body)} B")
        print("Post body: ")
        if (len(post_body)<=500):
            print(post_body)
        else:
            print("Large => head:")
            print(post_body[:500])

        post_data: dict = {}
        try:
            post_data = json.loads(post_body)
        except:
            post_data = {}
            resp_code = 400

        request = {}
        if 'request' in post_data.keys():
            if type(post_data["request"]) is dict:
                print("Request is dict!")
                request = PredictionRequest(post_data["request"])
            elif type(post_data["request"]) is list:
                print("Request is list!")
                number_of_requests = len(post_data["request"])
                print(f"Individual requests: {number_of_requests}")
                prediction_request_group = PredictionRequests(post_data["request"])
                request = prediction_request_group.requests
            else:
                print("Request structure is unexpected!")
                print(type(post_data["request"]))
                action="invalid"
                resp_code = 400
        else:
            print("Unexpected request structure!")
            resp_code = 400

        print("-----------------------------------------------------------------------")
        """
        action: received action
            function: specifies function in controller
            input: decides to pass/not pass POST data as an argument
            description: Externally available info about action.
        """
        action_tree = controller_prediction.get_action_tree()

        if action in action_tree.keys() and action != "info":
            if action_tree[action]["input"]:
                response = action_tree[action]["function"](request)
            else:
                response = action_tree[action]["function"]()
        else:
            if action == "info":
                print("INFOCALL")
                resp_code = 201
            else:
                print("UNKNOWN ACTION")
                resp_code = 404
            response = {}
            response["available_actions"] = {}
            for key in action_tree.keys():
                description = action_tree[key]["description"]
                response["available_actions"][key] = description


        json_response = json.dumps(response)

        self.send_response(resp_code)
        self.send_header("Content-type", "application/json")
        self.end_headers()
        self.wfile.write(json_response.encode())
        #self.wfile.close()
        return

def run(host, port):
    server_address = (host, port)
    server = HTTPServer(server_address, GetHandler)
    print (f'Starting v1 server at http://{host}:{port}')
    server.serve_forever()
