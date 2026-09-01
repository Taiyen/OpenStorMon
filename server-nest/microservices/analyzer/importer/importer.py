"""

TODO: log data stats
TODO: typing of results + check structure
TODO: solve empty in this module

Lower priority:
TODO: change method to custom nan handling
TODO: integrity check of translate_freq

"""
import pandas as pd
import numpy as np

import importer.dbwork as dbwork

from utility.logger import log

DEVELOP_SAVE = False

def collect_db_data(schema, table, metric, item_id, time_name="time", use_conn=False, conn=""):
    """
    Wraps dbwork.metrics_data
    """
    #log(f"collect_db_data: Received: schema:{schema} table:{table} metric:{metric}")

    time_series = dbwork.metrics_data(table, metric, item_id, time_name, use_conn, conn)

    return time_series


def processing_of_import(
    time_series_data,
    frequency,
    label="data",
    nan_handling='infer'
):
    """
    Function takes array in shape of [[time, value]] to prepare pandas dataframe
    with columns ['Date', 'Value', 'valid_map'].

    Data operations:
    1) prepare valid_map: [boolean], saved to dataframe['valid_map']
    2) resample to proper frequency: input data could have empty
       Date points, data are later processed as np.arrays
    3) fill possible remaining gaps

    (Optional) DEVELOP_SAVE=True => save used dataframe to CSV for development purposes

    Optional improvements:
    TODO: check shape of input / typing of input
    TODO: check data

    """

    #timeseries = np.array(time_series_data, dtype=object)
    df = pd.DataFrame(time_series_data, columns = ['Date', 'Value'])

    df['Date'] = pd.to_datetime(df['Date'], utc=True)
    df = df.sort_values("Date")

    df.set_index('Date', inplace=True)

    translate_freq = {
        '5m': '5min',
        '20m': '20min',
        '6h': '6h',
        '1d': '1D',
    }

    # older versions of pandas use following arguments
    translate_freq_backup = {
        '5m': '5T',
        '20m': '20T',
        '6h': '6H',
        '1d': '1D',
    }

    try:
        df = df.asfreq(translate_freq[frequency])
        empty_map = pd.Series(df.asfreq(translate_freq[frequency])["Value"]).isna()
    except:
        log("Exception: pandas translate frequency")
        df = df.asfreq(translate_freq_backup[frequency])
        empty_map = pd.Series(df.asfreq(translate_freq_backup[frequency])["Value"]).isna()

    df["valid_map"] = np.logical_not(empty_map)

    if nan_handling == 'infer':
        # for currently used pandas version
        try:
            df["Value"] = df['Value'].infer_objects(copy=False).interpolate()
        except:
            log("Exception: pandas cannot use linear gapfilling")
            try:
                df = df.bfill()
            except:
                df = df.fillna(method="bfill")
    else:
        #df = df.fillna(method="nearest")
        df = df.fillna(np.nanmean(df["Value"].to_numpy()))

    """
    If there is new metric added via migration to view table,
    then its retrieved values are null since the first
    available date in table.
    """
    if not df["valid_map"].iloc[0]:
        save = 0
        for i in df.index:
            if df["valid_map"][i]:
                save = i
                break
        df = df.loc[save:]


    if DEVELOP_SAVE:
        # manual setup of DEVELOP_SAVE
        # provides simple external access to used dataframe for dev purposes
        # make sure you have dev_dir
        df_save = pd.DataFrame(df["Value"].tolist())
        dev_dir = "/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/analyzer/data"
        try:
            df_save.to_csv(f"{dev_dir}/last_{label}_{frequency}.csv")
            df_save.to_csv(f"{dev_dir}/last_{frequency}.csv")
        except:
            print("Data are not saved. Something is wrong.")

    return df


