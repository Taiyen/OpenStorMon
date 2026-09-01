import pandas as pd

def load_xormon_cpu_data():
    # DEV
    import importer.datalake as datalake
    complete_df = datalake.load_xormon_cpu()
    return complete_df

def preload_data():
    import os

    this_file_path = os.path.dirname(os.path.realpath(__file__))
    sample_path = f"{this_file_path}/../data/sample.csv"

    df = load_data()
    df.to_csv(sample_path)
    return df

def preload_data_from_xormon_export():
    """
    Process XorMon import and save as a single CSV
    with structure ready for benchmark evaluations.
    """
    import os
    source_import_path = f"{this_file_path}/../data/vmware_vms.csv"
    target_path = f"{this_file_path}/../data/vmware_vms_cpu.csv"

    this_file_path = os.path.dirname(os.path.realpath(__file__))
    item_names = df["item"].unique()
    res_dict = {}

    df = pd.read_csv(source_import_path)
    for i, item in enumerate(item_names):
        res_dict[item] = df.loc[df['item'] == item]['cpu_utilization_cores [CPU core]'].values

    df_new = pd.DataFrame.from_dict(res_dict)

    df_new.to_csv(target_path)

    return df_new

def load_preloaded_data_xormon():
    import os

    this_file_path = os.path.dirname(os.path.realpath(__file__))
    sample_path = f"{this_file_path}/../data/vmware_vms_cpu.csv"

    df = pd.read_csv(sample_path)
    return df

def load_preloaded_data():
    import os

    this_file_path = os.path.dirname(os.path.realpath(__file__))
    sample_path = f"{this_file_path}/../data/sample.csv"

    df = pd.read_csv(sample_path)
    return df

def load_data():
    # DEV
    import importer.datalake as datalake

    dataset = "rnd"#"rnd"
    #dataset = "disk_group_dataset_01"#"disk_group_dataset_01"
    metric = "cpu"
    #metric = "capacity"
    metrics_name="general_metrics"
    url = f'http://127.0.0.1:8000/datalake/datasets/{dataset}/'
    #x = requests.get(url)
    #print(x.json())
    complete_df = datalake.load(dataset, metric, metrics_name, sample_count=350)
    try:
        complete_df = datalake.load(dataset, metric, metrics_name, sample_count=350)
    except:
        print("Datalake service might not be up")

    return complete_df

