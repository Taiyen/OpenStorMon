"""

Important Endpoints:
--------------------

POST /analyzer/detection
- process set of detection requests [SingleDetectionRequest]
- response for each request: labels

GET /analyzer/detection (NOTE: development only)
- development endpoint: return last HTML page generated during POST /analyzer/detection/generate

POST /analyzer/detection/generate
- process set of detection requests [SingleDetectionRequest]
- response is HTML div with encoded pics

POST /analyzer (TODO: global change to /analyzer/prediction)
- prediction endpoint, empty request returns set of actions

GET /analyzer/detection/test
- self test

Docs:
-----
TODO: internal wiki links
TODO: descriptive jupyters

Tasks:
------
TODO: use frequency
TODO: enable mode: peak

TODO: compare and finalize method for sensitivity:
    stable sensitivity to probability -> estimation
    vs
    sensitivity to hard limit based "upto" rule
= indication should be robust and as computation light as possible

TODO: detection/generate: limit description item count
TODO: detection/generate: style: labels, color, presentation

TODO: DB connection management
TODO: group operations on large matrix

TODO: detection/test: self-testing endpoint: unit tests

TODO: performance endpoint: on self: process larger volumes
TODO: check resource usage for performance endpoint


"""

from fastapi import FastAPI
from fastapi.responses import HTMLResponse, FileResponse
from fastapi.exceptions import RequestValidationError
from fastapi.responses import PlainTextResponse

import os
from multiprocessing import Pool
import traceback
from time import perf_counter

import numpy as np
import pandas as pd
import sys
import sample_plot

import measure.timing as timing

from typing import List
from typing import Union
from pydantic import BaseModel, Field

from dto.detection import SingleDetectionRequest, DetectionRequest, DetectionResponse
from dto.prediction import PredictionRequest, PredictionRequests
from dto.predictive_alerting import PredictiveAlertRequest

from classification import labels as classification_labels
import classification.classification as classification

import controller_prediction
import controller_detection
import controller_predictive_alerting

from dateutil.parser import parse
import configparser

app = FastAPI(
    strict_content_type=False # FastAPI 0.132.0
)

Config = configparser.ConfigParser()
Config.read('analyzer.ini')

EMPTY_RESPONSE = {}
ANALYZER_PATH = os.path.dirname(os.path.realpath(__file__))

PARALLELIZE_DETECTION = Config.getboolean('Parallelization', 'Detection')
DETECTION_PARALLELIZATION = Config.getint('Parallelization', 'DetectionParallelization')
PARALLELIZE_DETECTION_GENERATE = Config.getboolean('Parallelization', 'GenerateSample')
GENERATE_PARALLELIZATION = Config.getint('Parallelization', 'GenerateSampleParalellization')

REUSE_CONNECTION = Config.getboolean('Database', 'ReuseConnectionAnomaly')

DEVELOP_RETURN = Config.getboolean('Debug', 'DevelopReturn')
DEV_MODE = Config.getboolean('Debug', 'DevMode')


def _exit_when_orphaned(check_interval=5):
    """
    uvicorn workers keep serving (and holding the port) when their supervisor is killed
    alone, which blocks every later analyzer start with "address already in use".
    Exit as soon as the parent process changes (reparented to init/subreaper).
    """
    import threading
    import time as _time
    parent_pid = os.getppid()

    def watch():
        while True:
            _time.sleep(check_interval)
            if os.getppid() != parent_pid:
                print(f"Parent process {parent_pid} is gone, worker {os.getpid()} exiting.", flush=True)
                os._exit(0)

    threading.Thread(target=watch, name="parent-watch", daemon=True).start()


_exit_when_orphaned()


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc: RequestValidationError):
    """
    wrong input format / parsing error
    log request
    """
    message = "RequestValidationError: \n"

    for error in exc.errors():
        message += f"Error: {error['msg']} \n"

    print(message, file=sys.stderr)
    try:
        print(await request.json(), file=sys.stderr)
    except:
        print("Error during request.json()", file=sys.stderr)
        print(request)
    return PlainTextResponse(message, status_code=422)


@app.get("/analyzer")
async def root():
    return {
        "message": "Analyzer service.",
        "prediction-path": "/analyzer",
        "detection-path": "/analyzer/detection",
        "dev-data-path": "/analyzer/data",
    }


@app.get("/analyzer/detectionCapabilityCheck")
async def detection_capability():
    return {
        "status": 1,
        "message": "Analyzer is anomaly detection capable"
    }

@app.get("/analyzer/detection/test")
async def detection_test():
    """
    Run tests:
    - API
    - module unit tests
    """
    pass


@app.post("/analyzer/detection")
async def read_items(post_data: List[SingleDetectionRequest]):
    """
    TODO: describe endpoint: return precomputed levels for visuals
    TODO: special benchmarking requests

    2 ways to run:
    - known request: reuse
        - load classifier
        - modify timeseries load query: select minimal interval
        - apply classifier = extend train interval, create response
        *has response
        - save classifier
    - new request
        - load timeseries
        - init and apply classifier
        *has response
        - save classifier

    """
    responses = []

    timer = timing.Timer("TOTAL")
    timer.start()
    if (PARALLELIZE_DETECTION):

        with Pool(DETECTION_PARALLELIZATION) as pool:
            try:
                responses = pool.map(process_detection_request_data, post_data)
            finally:
                pool.close()
                pool.join()
    elif REUSE_CONNECTION:
        # experimental connection reuse
        import importer.dbwork as db
        import psycopg2
        (db_name, db_user, db_host, db_pwd, db_port) = db.get_db_login(escaped=False)
        conn = psycopg2.connect(database = db_name,
                                user = db_user,
                                host = db_host,
                                password = db_pwd,
                                port = db_port)
        conn.autocommit = True
        for request_data in post_data:
            response = process_detection_request_data(request_data,True, conn)
            responses.append(response)
        conn.close()
    else:
        for request_data in post_data:
            response = process_detection_request_data(request_data)
            responses.append(response)

    timer.stop()
    print(f"PERF: TotReq:{len(post_data)} TotTime:{sum(timer.all_times):0.3f}s TpR:{sum(timer.all_times)/(len(responses)+0.0001):0.3f}")

    return responses

@app.post("/analyzer/prediction/alert")
async def read_items(post_data: List[PredictiveAlertRequest]):
    """
    """
    print("/analyzer/prediction/alert")
    responses = []

    timer = timing.Timer("TOTAL")
    timer.start()
    #if (PARALLELIZE_DETECTION):
    #
    #    with Pool(DETECTION_PARALLELIZATION) as pool:
    #        try:
    #            responses = pool.map(process_detection_request_data, post_data)
    #        finally:
    #            pool.close()
    #            pool.join()
    if REUSE_CONNECTION:
        # experimental connection reuse
        import importer.dbwork as db
        import psycopg2
        (db_name, db_user, db_host, db_pwd, db_port) = db.get_db_login(escaped=False)
        conn = psycopg2.connect(database = db_name,
                                user = db_user,
                                host = db_host,
                                password = db_pwd,
                                port = db_port)
        conn.autocommit = True
        for request_data in post_data:
            response = controller_predictive_alerting.compute_predictive_alert(request_data, True, conn)
            responses.append(response)
        conn.close()
    else:
        for request_data in post_data:
            response = controller_predictive_alerting.compute_predictive_alert(request_data)
            responses.append(response)

    timer.stop()
    print(f"PERF: TotReq:{len(post_data)} TotTime:{sum(timer.all_times):0.3f}s TpR:{sum(timer.all_times)/(len(responses)+0.0001):0.3f}")

    return responses


def process_detection_request_data(request_data: SingleDetectionRequest, use_conn=False, conn=""):
    response = DetectionResponse(request=request_data)
    try:
        request = DetectionRequest(request_data)
        if not request.is_valid():
            print("NOT PROCESSABLE: invalid request")
            print(request_data)
            response.set_msg(f"NOK: {request.validity_msg}")
            response.set_state("NOK")
            return response.as_dict()

        if not request.is_executable():
            print("Not executable: time condition")
            print(request_data)
            response.set_msg(f"Last alert time > now - repeat")
            response.set_state("OK")
            return response.as_dict()

        processed_df, classifier_representation = controller_detection.run_detection(request, use_conn, conn)
        ret_df = processed_df.tail(300)

        try:
            date_last = parse(request.last_alert)
            print("DATE LAST: ", date_last)
            ret_df = processed_df[processed_df.index>date_last].tail(300)

        except:
            print("EXCEPTION!!!")
            traceback.print_exc()
            ret_df = processed_df.tail(300)

        """
        Exclude double alert

        | ...!!!!!! | !!!...... |  --->  | ...!!!!!! | ---...... |
        | send mail | send mail |  --->  | send mail | no mail   |

        """
        side_shift = 12
        #try:
        #    if (
        #        processed_df[processed_df.index>date_last].head(side_shift)["labels"].to_numpy().sum() > 0
        #        and processed_df[processed_df.index<=date_last].tail(side_shift)["labels"].to_numpy().sum() > processed_df[processed_df.index>date_last].head(side_shift)["labels"].to_numpy().sum()
        #        and len(processed_df[processed_df.index>date_last].head(side_shift)["labels"].to_numpy()) > 0
        #        and processed_df[processed_df.index>date_last].head(side_shift)["labels"].to_numpy()[0]
        #    ):
        #        print("DOUBLE ALERT PREVENTION CUT")
        #        if ret_df.shape[0] > side_shift:
        #            ret_df["labels"].values[:side_shift] = [False for i in range(side_shift)]
        #        else:
        #            ret_df["labels"].values[:] = [False for i in range(len(ret_df["labels"].values))]
        #except:
        #    traceback.print_exc()

        if DEVELOP_RETURN:
            ret_df = processed_df[processed_df.index>date_last]

        #print(ret_df)
        ret_df = processed_df.tail(300).to_dict()
        ret_df = processed_df[processed_df.index>date_last].tail(300)
        ret_data = ret_df.to_dict()

        response.set_result(ret_data)
        response.set_msg("OK")
        response.set_state("OK")
    except Exception:
        print(f"ERROR occured during {request_data}")
        traceback.print_exc()
        response.set_msg("NOK: ERROR occured.")
        response.set_state("NOK")
    finally:
        # TODO: classifier representation logic
        return response.as_dict()


def process_descriptive_request(request_data):
    """
    response
    encoded_pictures

    """
    encoded_pictures = []

    response = DetectionResponse(request=request_data)
    labels = np.zeros_like(range(4000))

    try:
        request = DetectionRequest(request_data)

        if not request.is_valid():
            response.set_msg("NOK: {request.validity_msg")
            response.set_state("NOK")
            return response.as_dict()

        processed_df, classifier_representation = controller_detection.run_detection(request)

        if len(processed_df["labels"])>4000:
            labels = np.array(processed_df["labels"].values[-4000:])

        encoded_pictures = sample_plot.generate_encoded_descriptive_pictures(processed_df, request, classifier_representation)

        response.set_result(processed_df.tail().to_dict())
        response.set_msg("OK")
        response.set_state("OK")
    except Exception:
        print(f"ERROR occured during {request_data}")
        traceback.print_exc()
        response.set_msg("NOK: ERROR occured.")
        response.set_state("NOK")
    finally:
        return (response.as_dict(), labels, encoded_pictures)


@app.post("/analyzer/detection/generate", response_class=HTMLResponse)
async def read_items(post_data: List[SingleDetectionRequest]):
    """
    Generate alerting sample pics + stats.
    Endpoint for user feedback during parameter setup.
    """
    responses = []
    encoded_pictures = []
    cumulative_labels = np.array([])

    all_labels = []

    start_time = perf_counter()

    if (PARALLELIZE_DETECTION_GENERATE):
        p_count = GENERATE_PARALLELIZATION
        if len(post_data) < p_count:
            p_count = len(post_data)

        with Pool(p_count) as pool:
            try:
                all_data = pool.map(process_descriptive_request, post_data)
                for datapoint in all_data:
                    encoded_pictures.extend(datapoint[2])
                    responses.append(datapoint[0])
                    all_labels.append(datapoint[1])
            finally:
                pool.close()
                pool.join()
    else:
        for request_data in post_data:
            responses_partial, partial_labels, encoded_pictures_partial = process_descriptive_request(request_data)
            encoded_pictures.extend(encoded_pictures_partial)
            responses.append(responses_partial)
            all_labels.append(partial_labels)


    end_time = perf_counter()
    total_time = end_time - start_time
    if (len(post_data) > 0):
        time_per_request = total_time / len(post_data)
    else:
        time_per_request = 0


    for labels in all_labels:
        if len(cumulative_labels) == 0:
            cumulative_labels = labels
        try:
            cumulative_labels = np.logical_or(cumulative_labels, labels)
        except Exception:
            traceback.print_exc()

    ## NOTE: inactive, only prepared: TODO: activate
    #cumulative_labels = classification_labels.apply_compound(cumulative_labels,interval=5)

    page_alert_scheme_picture = ""
    page_pictures = ""
    try:
        encoded_picture = sample_plot.plot_labels(cumulative_labels)
        page_alert_scheme_picture += f"""<img src="data:image/png;base64,{encoded_picture}"alt="Base64 encoded image"/>\n"""
    except:
        pass

    for endoded_pic in encoded_pictures:
        page_pictures += f"""<br><br><br><img src="data:image/png;base64,{endoded_pic}"alt="Base64 encoded image"/>\n"""

    lab_prev = False
    total_alert_events = 0
    # computation based on current logic
    for lab in cumulative_labels:
        if not lab_prev and lab:
            total_alert_events +=1
        lab_prev = lab

    status_message = f"""
    Anomalous event estimation based on current settings. <br><br>
    Estimated distinct alert event count: {total_alert_events} <br>
    """
    perf_message = f"""
    ItemCount={len(post_data)},
    TotalTime={total_time:.2f},
    TpR={time_per_request:.2f}
    """

    page = f"""
    {status_message}
    <br>
    <br>
    <div>
    <br><br>
    {page_alert_scheme_picture}
    <br><br>
    {page_pictures}
    <br><br>
    {perf_message}
    <br><br>
    </div>
    """

    # NOTE: DEVELOPMENT
    if DEV_MODE:
        f = open(f"{ANALYZER_PATH}/data.html", "w")
        f.write(page)
        f.close()

    print(ANALYZER_PATH)
    return page


class SinglePredictionRequest(BaseModel):
    command: str # "predict_cpu" | "predict_capacity" | "predict_vm",
    frequency: str
    db_schema: str = Field(..., alias='schema')
    table: str
    column: str
    id: str
    max: float

class InPredictionRequest(BaseModel):
    request: Union[List[SinglePredictionRequest], SinglePredictionRequest]


# TODO: redo endpoint to /analyzer/prediction
@app.post("/analyzer")#/prediction")
async def read_items(action: Union[str , None], post_data: Union[InPredictionRequest, None]):
    t = timing.Timer("TOTAL SERVICE TIME")
    t.start()
    post_data = post_data.dict()
    print(f"Received request: {post_data}")
    #print(f"Received request: {post_data}")
    print(f'Received action: {action}')

    # copy from v1
    action_tree = controller_prediction.get_action_tree()

    request = {}
    if type(post_data) == dict and 'request' in post_data.keys():
        if type(post_data["request"]) is dict:
            print("Request is dict!")
            request = PredictionRequest(post_data["request"])
        elif type(post_data["request"]) is list:
            print("Request is list!")
            number_of_requests = len(post_data["request"])
            print(f"Individual requests: {number_of_requests}")
            request = PredictionRequests(post_data["request"])
        else:
            print("Request structure is unexpected!")
            print(type(post_data["request"]))
            action="invalid"
            resp_code = 400
    else:
        print("Unexpected request structure!")
        resp_code = 400
    response  = {}

    if action in action_tree.keys() and action != "info":
        takes_input = action_tree[action]["input"]
        if takes_input:
            # only expected input is in request format => only one check, should be here
            response = action_tree[action]["function"](request)
        else:
            response = action_tree[action]["function"]()
    else:
        if action in action_tree.keys():
            print("INFOCALL")
        else:
            print("UNKNOWN ACTION")
            resp_code = 501
        response = {}
        response["available_actions"] = {}
        for key in action_tree.keys():
            description = action_tree[key]["description"]
            response["available_actions"][key] = description

    t.stop(show=True)

    return response

# DEVELOPMENT: load db data used for request
@app.post("/analyzer/data")
async def read_items(post_data: List[SingleDetectionRequest]):
    """
    DEVELOPMENT: get data used for requests
    """
    print(post_data)

    responses = []

    for request_data in post_data:
        try:
            request = DetectionRequest(request_data)

            if not request.is_valid():
                responses.append({
                    "result": EMPTY_RESPONSE,
                    "msg": f"NOK: {request.validity_msg}"
                })
                continue

            processed_df = controller_detection.load_data(request)
            #processed_df = processed_df.asfreq('20min')

            processed_df.pop("valid_map")

            responses.append({
                "result": processed_df.to_dict(), #NOTE: could be since last alert || default max
                "msg": "OK"
            })

        except Exception:
            print(f"ERROR occured during {request_data}")
            traceback.print_exc()
            responses.append({
                "result": EMPTY_RESPONSE,
                "msg": "NOK: ERROR occured."
            })

    return responses
