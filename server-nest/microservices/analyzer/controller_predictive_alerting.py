from dto.predictive_alerting import PredictiveAlertRequest, PredictiveAlertResponse
import prediction
import time
import numpy as np
import classification.datagen as datagen
import importer.importer as importer
from dateutil import parser
import traceback

def compute_predictive_alert(request: PredictiveAlertRequest, reuse_conn=False, conn=None) -> PredictiveAlertResponse:
  """
  - collect data
  - create prediction
  - evaluate threshold
  """
  try:
    series = importer.collect_db_data(
      request.db_schema,
      request.table,
      request.metric,
      request.item_id,
      time_name="bucket",
      use_conn=reuse_conn,
      conn=conn
    )
    interval = "20m"
    interval = "6h"
    min_series_len = 4*7
    intervals_secs= {
      "5m": 5*60,
      "20m": 20*60,
      "1h": 60*60,
      "6h": 6*60*60,
    }
    interval_secs=intervals_secs[interval]

    df = importer.processing_of_import(series,interval)
    series = df["Value"].to_numpy(dtype=float)
    last_time = str(df.index.max())
    date = parser.parse(last_time)
    unix_time_last = date.timestamp()

    valid_map = np.array(df["valid_map"].to_numpy())

    #series = np.add(datagen.gaussian_noise(10000),1)

    #
    # Predict
    #
    predictions = prediction.predictive_alert_set(
      data=series,
      start_time=unix_time_last,
      multiply_key=interval,
      valid_map=valid_map
    )

    prediction_model = request.model
    #prediction_model="trend"
    #prediction_model="trend_30_days"
    #prediction_model="trend_60_days"
    #prediction_model="trend_120_days"

    if prediction_model == 'auto':
      prediction_model = 'reactive-robust_weekly_extrapolation'

    if not prediction_model in predictions.keys():
      # trend always exists
      prediction_model = 'trend'
      prediction_model = 'reactive-robust_weekly_extrapolation'

    prediction_data = predictions[prediction_model]["prediction"]
    start_steps = predictions[prediction_model]["start_steps"]

    #
    # Trigger
    #
    threshold = request.threshold
    interval_to_hit = request.days_to_threshold * prediction.steps_in_day[interval]

    ranged_prediction = prediction_data[start_steps:]
    if len(ranged_prediction) > interval_to_hit:
      ranged_prediction = ranged_prediction[:interval_to_hit]

    summa = np.sum(
      ranged_prediction>np.multiply(np.ones_like(ranged_prediction),threshold)
    )

    if len(series) > min_series_len:
      trigger_alert = summa > 0
    else:
      trigger_alert = False

  except:
    trigger_alert = False
    traceback.print_exc()

  #
  # Response
  #
  if trigger_alert:
    from datetime import datetime
    #print(datetime.fromtimestamp(predictions["trend_60_days"]["start_time"]))
    data_times = np.array([datetime.fromtimestamp(unix_time_last-interval_secs*i) for i in range(len(series))][::-1])
    pred_times = [datetime.fromtimestamp(unix_time_last+interval_secs*(i-start_steps)) for i in range(len(prediction_data))]

    ret = {
      'data':{},
      'prediction':{},
    }

    if (len(valid_map)>0):
      data_times=data_times[valid_map]
      series=series[valid_map]

    for ts, value in zip(data_times, series):
      ret['data'][ts] = value
    for ts, value in zip(pred_times, prediction_data):
      ret['prediction'][ts] = value
    #print(ret)

    return PredictiveAlertResponse(
      triggered=trigger_alert,
      request=request,
      prediction=ret['prediction'],
      data=ret['data']
    )
  else:
    return PredictiveAlertResponse(
      triggered=trigger_alert,
      request=request,
      prediction=None,
      data=None
    )
