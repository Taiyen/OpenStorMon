import pandas as pd
import matplotlib.pyplot as plt
import requests
import warnings
warnings.simplefilter(action='ignore', category=FutureWarning)

# TODO: move to config
DATALAKE_BASE_URL="http://127.0.0.1:8000"

def load_xormon_cpu():
    url = f'{DATALAKE_BASE_URL}/datalake/datasets/xormon_lpar_cpu_october_2024'
    x = requests.get(url)
    next_df = pd.DataFrame()

    for timeseries_name in x.json()['datasets']:
        url = f'{DATALAKE_BASE_URL}/datalake/datasets/xormon_lpar_cpu_october_2024/{timeseries_name}/general_metrics/cpu'
        x = requests.get(url)
        try:
            df = pd.read_json(x.json()["metric"])
            series = df["cpu"].to_numpy()
            next_df[timeseries_name] = series
            #plt.plot(series)
            #plt.show()
        except:
            pass
    return next_df

# or disk_group_dataset_01
def load(dataset="rnd", metric="cpu", metrics="general_metrics", sample_count=50):
  SHOW_PLOT = False
  frequency = "5m"

  def get_datasets(dataset):
      url = f'{DATALAKE_BASE_URL}/datalake/datasets/{dataset}'
      x = requests.get(url)
      available_datapoints = x.json()["datasets"]
      print(available_datapoints)

      return available_datapoints

  available_datapoints = get_datasets(dataset)
  print(available_datapoints)

  perf_results = {}

  #
  # SAMPLE DATA
  #
  url = f'{DATALAKE_BASE_URL}/datalake/datasets/{dataset}/{available_datapoints[1]}/{metrics}/{metric}'
  print(url)
  x = requests.get(url)
  print(x.json())
  proto_df = pd.read_json(x.json()["metric"])
  print(url)
  df = pd.DataFrame(columns = ['Date', 'Value'])
  #df["Date"] = proto_df["Date"] # Date or time
  df["Value"] = proto_df[metric]

  data_json = {"request": df["Value"].tolist()}
  data = df["Value"]
  series = df["Value"]


  def get_series_from_datapoint(datapoint):
      url_datalake = f'{DATALAKE_BASE_URL}/datalake/datasets/{dataset}/{datapoint}/{metrics}/{metric}'
      x = requests.get(url_datalake)
      proto_df = pd.read_json(x.json()["metric"])

      #print(url_datalake)

      df = pd.DataFrame(columns = ['Date', 'Value'])

      #df["Date"] = proto_df["Date"]
      df["Value"] = proto_df[metric]

      series = proto_df[metric]

      return series

  def test_train_from_series(series, split_coeff=7/10):
      split_point = int(len(series)*split_coeff)
      train_data = series[:split_point].tolist()
      test_data = series[split_point:].tolist()
      return train_data, test_data

  def data_to_prediction(train_data):
      data_json = {"request": list(train_data)}

      url_analyzer = f'http://127.0.0.1:3020/analyzer?action=process_series'
      x = requests.post(url_analyzer, json=data_json)
      prediction = x.json()

      return prediction

  next_df = pd.DataFrame()

  #
  # Load all datapoints to single DataFrame
  #
  for datapoint in available_datapoints[:sample_count]:#[:110]:

    url_datalake = f'{DATALAKE_BASE_URL}/datalake/datasets/{dataset}/{datapoint}/{metrics}/{metric}'
    try:
        series = get_series_from_datapoint(datapoint)
        next_df[datapoint] = series
    except:
        pass

  return next_df

