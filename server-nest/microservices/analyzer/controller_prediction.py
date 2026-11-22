"""
Controller is supposed to compose modules on high level of abstraction.

Lower priority:
TODO: enhanced backup saving system: if times_to_fill includes non-existent request, then save request to database
TODO: size measurements

"""
import queue
import threading
import traceback

import prediction

import importer.importer as importer
import importer.dbwork as dbwork

import measure.timing as timing
from utility.logger import log

from typing import List
from dto.prediction import PredictionRequest, PredictionRequests


def get_action_tree():
    return {
        "info":{
            "description": "Information call. Returns list of all available actions."
        },
        "add_requests_and_calculate_all": {
            "function": add_requests_and_calculate_all,
            "input": True,
            "description": "Adds received requests from POST body to database."
        },
        "calculate_all": {
            "function": recompute_saved_predictions,
            "input": False,
            "description": "Runs all calculations for saved request."
        },
        "load_prediction": {
            "function": load_data,
            "input": True,
            "description": "Preferred way to call prediction. Takes request, returns prediction JSON."
        },
        "load_times_to_fill": {
            "function": load_data_for_capacity_table,
            "input": True,
            "description": "Load saved times from DB."
        },
        #-----------------------------------------------------------------------
        "calculate_now": {
            "function": process_one_request,
            "input": True,
            "description": "DEVELOPMENT: Calculates and returns prediction for one request."
        },
        "do_one_and_save": {
            "function": process_one_and_save,
            "input": True,
            "description": "DEVELOPMENT: Calculates one prediction and saves appropriate data to prediction table."
        },
        "request_to_database": {
            "function": request_to_database,
            "input": True,
            "description": "DEVELOPMENT: Saves one request to prediction table without computations."
        },
        "return_data_for_request": {
            "function": data_used_for_request,
            "input": True,
            "description": "DEVELOPMENT: Returns performance data that are used for computations."
        },
        "drop_prediction_table": {
            "function": drop_prediction_table,
            "input": False,
            "description": "DEVELOPMENT: Drops prediction table."
        },
        "process_series": {
            "function": run_all_processings,
            "input": True,
            "description": "DEVELOPMENT: Processes input series. Returns prediction. Expects 5m frequency."
        },
        "requests_to_database": {
            "function": more_requests_to_database,
            "input": True,
            "description": "DEVELOPMENT: Saves requests to DB without computations."
        },
    }


def load_data(request: PredictionRequest):
    """
    Purpose: get prediction timeseries data
    """
    request.show()
    prediction = {}

    if request.analyzer_command == "predict_capacity":
        try:
            prediction = dbwork.load_prediction_response(request)
        except:
            log("Problem during prediction retrieval.")

    if prediction == {}:
        prediction = process_one_request(request)

    return prediction


#--------------------------------------------------------------------
# Background recompute
#
# Saving + computing a batch takes minutes, far beyond the caller's HTTP timeout, and
# running it inside the request handler blocks the server: other requests stall and
# SIGTERM is not handled until the batch ends, so the process manager SIGKILLs it.
# Batches are therefore queued and processed one by one in a daemon thread
# (does not delay process exit).

_recompute_queue: "queue.Queue" = queue.Queue()
_recompute_thread = None
_recompute_thread_lock = threading.Lock()


def _ensure_recompute_thread():
    # started lazily - uvicorn forks workers after import, threads do not survive fork
    global _recompute_thread
    with _recompute_thread_lock:
        if _recompute_thread is None or not _recompute_thread.is_alive():
            _recompute_thread = threading.Thread(target=_recompute_loop, name="prediction-recompute", daemon=True)
            _recompute_thread.start()


def _recompute_loop():
    while True:
        requests = _recompute_queue.get()
        try:
            # inserts/updates each row with its computed result - no empty pre-save that would
            # temporarily overwrite existing times to fill with the 365 default
            process_more_requests(requests)
        except Exception:
            log("Problem occured during the process of adding values to prediction table or computation.")
            traceback.print_exc()
        finally:
            _recompute_queue.task_done()


def add_requests_and_calculate_all(requests):#: PredictionRequests | List[PredictionRequest]):
    """
    Purpose: compute time to reach value (% of max, max)
             save it to prediction table with prediction timeseries

    1) add received requests to prediction table as insert/update
    2) process received requests
    3) save calculated response data to prediction table

    Runs asynchronously, returns immediately after queueing.

    """
    if not isinstance(requests, (list, PredictionRequests)):
        requests = [requests]
    # materialize - PredictionRequests iterator state must not be shared with the request thread
    requests = [request for request in requests]

    log(f"ADD REQUESTS: {len(requests)} queued (batches waiting: {_recompute_queue.qsize()})")
    _ensure_recompute_thread()
    _recompute_queue.put(requests)

    return {"Message": "Queued"}


def load_data_for_capacity_table(requests):#: PredictionRequests | List[PredictionRequest]):
    """
    Purpose: load saved times to fill max and % of max

    1) execute one select on prediction table
    2) filter output for desired requests and return it

    """
    log("load_data_for_capacity_table")

    id_metric = []
    commands = set()
    for request in requests:
        if not isinstance(request, PredictionRequest):
            request = PredictionRequest(request)

        if request.is_valid():
            id_metric.append((request.item_id, request.metric))
            commands.add(request.analyzer_command)
        else:
            log("PROBLEM: request keys are not ok")

    res = dbwork.load_all_prediction_times_to_fill(id_metric, list(commands))

    return res


#--------------------------------------------------------------------

def recompute_saved_predictions():
    log("TASK: compute capacity predictions, get times to fill")
    requests: List[PredictionRequest] = dbwork.load_all_prediction_table_requests()

    process_more_requests(requests)


def process_one_request(request: PredictionRequest, more_models=True):
    """
    Purpose: compute prediction based on request

    """
    t = timing.Timer("Processing command")

    if not request.is_valid():
        log("WRONG request structure!")
        return {}

    t.start("database")
    log("COLLECTING METRIC FROM DATABASE")

    time_series = importer.collect_db_data(request.schema, request.table, request.metric, request.item_id, request.time_name)

    t.stop()

    if ( len(time_series) == 0):
        return {}

    t.start("preprocessing")
    log("PREPROCESSING")

    processed_df = importer.processing_of_import(time_series, request.frequency, label=request.table)

    t.stop()
    t.start("computations")
    log("DATA TO ANALYZER")

    prediction_result = prediction.execute_command(request, processed_df)

    t.stop()
    t.summary()

    return prediction_result


#--------------------------------------------------------------------

def request_to_database(request: PredictionRequest):
    log("Saving request to prediction table.")

    if not isinstance(request, PredictionRequest):
        request = PredictionRequest(request)

    if request.is_valid():
        dbwork.update_prediction_table(request, {})
    else:
        log("Request is NOK:")
        log(request)
        return {"message": "Wrong request structure!"}

    return {}


def more_requests_to_database(requests):#: PredictionRequests | List[PredictionRequest]):
    log("Saving requests to prediction table.")

    for request in requests:
        if not isinstance(request, PredictionRequest):
            request = PredictionRequest(request)
        if request.is_valid():
            single_response = dbwork.update_prediction_table(request, {})
        else:
            log("Wrong request body!")
            print(request)
            #return {"Message": "Check post body"}

    return {"Message": "Done"}

#--------------------------------------------------------------------

def process_one_and_save(request: PredictionRequest):
    log(f"Request: {request}")
    response = process_one_request(request)
    dbwork.update_prediction_table(request, response)


def process_more_requests(requests: List[PredictionRequest]):
    # one failing item (missing column, too short/empty series...) must not abort the rest
    for request in requests:
        if not isinstance(request, PredictionRequest):
            request = PredictionRequest(request)
        if not request.is_valid():
            continue
        try:
            response = process_one_request(request)
            # execute_command returns None when there are no data
            dbwork.update_prediction_table(request, response or {})
        except Exception:
            log(f"Prediction failed: {request.item_id} {request.table} {request.metric}")
            traceback.print_exc()


def drop_prediction_table():
    dbwork.delete_prediction_table()
    return {}


def data_used_for_request(request: PredictionRequest):
    """
    This is used for testing/checking purposes. Returns data corresponding to request
    after gapfilling.

    TODO: cut out to make sure the same process is actually followed during recompute_saved_predictions()

    """
    time_series_data = importer.collect_db_data(request.schema, request.table, request.metric, request.item_id, request.time_name)

    df = importer.processing_of_import(time_series_data, request.frequency, label=request.table)

    data = df["Value"].to_numpy(dtype=float)

    return {"data": data.tolist()}


def run_all_processings(data):
    """
    DEVELOPMENT

    """
    data = data["request"]

    # ideally make cycle/find how to get list of processings/responses per model
    prediction_result = prediction.predict_cpu(data, 0, multiply_key="5m")

    return prediction_result
