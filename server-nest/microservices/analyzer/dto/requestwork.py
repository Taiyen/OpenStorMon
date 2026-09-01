"""
DONE:
- parse request structure
- check request keys
- check prediction response keys
- check implementation of request -> command
- check implementation of received pair command-frequency 

TO DECIDE:
check command

TODO: add relevancy check of commands (this feature might be problematic: excessive reading of db)


"""
from utility.logger import log


def check_prediction_response_structure(prediction):
    log("Checking response structure")

    names_to_check = ('prediction', 'name', 'start_time', 'days_to_100_percent_fill')

    for prediction_name in prediction.keys():
        for name_to_check in names_to_check:
            if not name_to_check in prediction[prediction_name].keys():
                log(f"[!] Name {name_to_check} is not in prediction {prediction_name}")

    pass

"""
import json

def save_response(response, save_command):
    if not response:
        log("No response!")
    else:
        log("Saving response")
        filename = f"{total_path}/xormonyzer/temporary_data/{save_command}.json"
        filename = f"/home/lpar2rrd/nextgen/nextgen/server-nest/microservices/analyzer/tmp_data/{save_command}.json"

        pd.DataFrame(response).to_csv(filename)
        with open(filename, 'w') as outfile:
            json.dump(response, outfile)

    return save_command
"""
