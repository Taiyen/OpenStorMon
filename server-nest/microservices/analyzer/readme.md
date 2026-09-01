#### Description
Service to analyze and predict XorMon timeseries data.

#### USED PACKAGES:
- numpy
- pandas
- uvicorn
- FastAPI
- psycopg2
- SQLAlchemy
- sqlalchemy-timescaledb
- pydantic


#### Installation into XorMon:
```
su -
apt install python3-venv
su xormon

cd ~/xormon-ng/server-nest/
python3 -m venv venv
venv/bin/python3 -m ensurepip --upgrade
venv/bin/python3 -m pip install --upgrade pip
venv/bin/python3 -m pip install -r microservices/analyzer/requirements/requirements.txt
```

#### PROJECT STRUCTURE:
```
.
|
|-- analyzer-service.py: core service
|
|-- analyzer_service_v1.py: basic http service, prediction only
|-- analyzer_service_v2.py: uvicorn + FastAPI based http service
|
|-- check_requirements.py: various requirements checks: venv, libs, installation hints
|
|-- controller.py: pass request and mediate all prediction tasks
|-- controller_detection.py: pass request and mediate all detection tasks
|
|-- analyzer.py: combines prediction models and prepares prediction response
|
|-- classification: outlier/anomaly detection
|   |-- classification.py
|   |-- classifiers.py
|   |-- datagen.py: data modifications to evaluate classifiers
|   |-- labeling_performance_metrics.py
|   |-- performance.py
|   |-- labels.py
|   |-- visuals.py
|   `-- outlier.py: older module, used to improve predictions
|
|-- importer: load data from database or other sources
|   |-- datalake.py: call external datasource
|   |-- datasets.py: load datasets for tests
|   |-- dbwork.py
|   `-- importer.py
|
|-- measure: timerun, model quality and performace
|   |-- evaluation_metrics.py
|   `-- timing.py
|
|-- model: all modeling work
|   |-- models.py
|   |-- tools.py
|   |-- seasons.py
|   `-- transformation.py
|
|-- requirements: installation
|   |-- requirements-3.11.txt
|   |
|   |-- requirements-dev-v2.txt
|   |-- requirements-dev.txt
|   |
|   |-- requirements-v1.txt
|   |
|   |-- requirements-v2-versioned.txt
|   |-- requirements-v2.txt
|   |
|   `-- requirements.txt: installation default
|
|-- request: extra typing, DTO, checks
|   |-- detection.py
|   |-- prediction.py
|   `-- requestwork.py
|
|-- utility: commonly used methods
|   |-- logger.py
|   |-- postprocess.py
|   |-- response_structure.py
|   `-- timeutils.py
|
|-- api_development.ipynb
|-- performances.ipynb: dev check
|-- startup.sh: dev start
|
`-- readme

```
