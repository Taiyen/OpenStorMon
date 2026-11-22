
"""
This module includes all operations needed to interact with XorMon database.

Basic operations
    - metrics:
        - load data
    - prediction table:
        - load data
        - load times to fill 90/100
        - save data

TODO: check login validity
TODO: separate prediction table -> class

TODO: check: are saves ok?
TODO: show sizes: table/row...
TODO: on upgrade (?) prediction table autodelete instead of migrations
TODO: use saved time to compute times_to_fill
TODO: do not remove response when adding new request to table
TODO: add tests

Lower priority
TODO: request-response table interface - object? - CREATE UPDATE DELETE READ
TODO: optimize database times

"""
import os
import urllib.parse
import datetime
import traceback

import sqlalchemy as db
from sqlalchemy.sql import select, insert, update, exists, and_
from sqlalchemy.orm import Session
from sqlalchemy import Table, Column, Integer, String, DateTime
from sqlalchemy import JSON

import psycopg2
from psycopg2 import sql

from typing import List
from dto.prediction import PredictionRequest
import utility.postprocess as postprocess

import measure.timing as timing
from utility.logger import log


PREDICTION_SCHEMA = 'public'
PREDICTION_TABLE_NAME = 'prediction'


def get_db_login(escaped=True):
    db_name = os.getenv("DB_DATABASE")
    db_user = os.getenv("DB_USERNAME")
    db_host = os.getenv("DB_HOST")
    db_pwd  = os.getenv("DB_PASSWORD")
    db_port = os.getenv("DB_PORT")

    if escaped:
        db_pwd = urllib.parse.quote_plus(db_pwd) # encode - special chars in pwd fix

    return (db_name, db_user, db_host, db_pwd, db_port)


def prepare_engine():
    log("Preparing engine")
    (db_name, db_user, db_host, db_pwd, db_port) = get_db_login(escaped=True)
    #timescaledb
    connection_string = f'timescaledb://{db_user}:{db_pwd}@{db_host}:{db_port}/{db_name}'

    # isolation_level="AUTOCOMMIT"
    engine = db.create_engine(connection_string)#, echo=True)
    # hint: use echo for logs
    #engine = db.create_engine(connection_string, echo=True)

    return engine


def start_engine_and_metadata():
    engine = prepare_engine()
    try:
        meta_data = db.MetaData(schema=PREDICTION_SCHEMA, bind=engine)
        meta_data.reflect(extend_existing=True)
    except:
        meta_data = db.MetaData()


    log("Loading sqlalchemy metadata")

    return engine, meta_data


def prediction_table_loading_exception(engine):
    log("Problem during table load...")
    inspector = db.inspect(engine)

    log(f"Checking existence of {PREDICTION_TABLE_NAME}...")
    if not inspector.has_table(PREDICTION_TABLE_NAME, schema="public"):
        log(f"Table {PREDICTION_TABLE_NAME} does not exist.")
    else:
        log(f"Table {PREDICTION_TABLE_NAME} exists.")

def create_prediction_table(meta_data, engine):
    PredictionTable = Table(
        PREDICTION_TABLE_NAME,
        meta_data,
        Column('command', String),
        Column('frequency', String),
        Column('schema', String),
        Column('table', String),
        Column('column', String),
        Column('id', String),
        Column('max', String),
        Column('date', DateTime),
        Column('time_to_full', String),
        Column('time_to_less', String),
        Column('max', String),
        Column('response', JSON),
    )
    try:
        meta_data.create_all(engine)
    except:
        log("Cannot create {PREDICTION_TABLE_NAME}")

def update_prediction_table(request: PredictionRequest, response):
    """
     IN: request dictionary

    - if non existent => create
    - if non existent props => insert props
    - update response (json) where props=props
    - return ? state message
    """
    log("--- UPDATE PREDICTION TABLE ---")
    time_now = datetime.datetime.now()

    time_to_less, time_to_full = postprocess.times_to_fill(response)

    if request.analyzer_command == "predict_capacity":
        response_json = response
    elif request.analyzer_command == "predict_cpu":
        response_json = {}
    else:
        # do not save prediction timeseries data
        response_json = {}

    #engine, meta_data = start_engine_and_metadata()
    engine = prepare_engine()
    meta_data = db.MetaData()

    try:
        log("Load existing table from name")
        with engine.connect() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema=PREDICTION_SCHEMA,
                                       extend_existing=True)
        #PredictionTable = meta_data.tables[f"{PREDICTION_SCHEMA}.{PREDICTION_TABLE_NAME}"]
    except:
        log(f"Table {PREDICTION_TABLE_NAME} does not exist.")
        log("Creating prediction table...")
        create_prediction_table(meta_data, engine)

    with engine.connect() as conn:
        PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                   meta_data,
                                   autoload_with=conn,
                                   schema='public',
                                   extend_existing=True)


    #
    # INSERT STATEMENT
    #
    insert_statement = insert(PredictionTable).values(
        command   = request.analyzer_command,
        frequency = request.frequency,
        schema    = request.schema,
        table     = request.table,
        column    = request.metric,
        id        = request.item_id,
        max       = str(request.maximal_value),
        response  = response_json,
        date      = time_now,
        time_to_full = time_to_full,
        time_to_less = time_to_less
    )

    #
    # UPDATE
    #
    # same key as does_row_exist (without max) - a changed max (e.g. added cores) is updated
    # instead of matching no row and keeping the stale one forever
    update_statement = update(PredictionTable).values(
        max           = str(request.maximal_value),
        response      = response_json,
        time_to_full  = time_to_full,
        time_to_less  = time_to_less,
        date          = time_now,
        ).where(
        and_(
            PredictionTable.c.command       == request.analyzer_command,
            PredictionTable.c.frequency     == request.frequency,
            PredictionTable.c.schema        == request.schema,
            PredictionTable.c.table         == request.table,
            PredictionTable.c.column        == request.metric,
            PredictionTable.c.id            == request.item_id,
        )
    )

    #
    # EXECUTE
    #
    row_exists = does_row_exist(request)

    # begin() commits on exit - SQLAlchemy 2.0 connect() no longer autocommits and would roll back
    with engine.begin() as conn:
        if row_exists:
            log("Updating prediction table")
            result = conn.execute(update_statement)
        else:
            log("Inserting into prediction table")
            result = conn.execute(insert_statement)

        log(result)

    engine.dispose()
    pass

def load_all_prediction_times_to_fill(id_metric, commands=None):
    # global capacity table

    t = timing.Timer("DB")
    t.start("Engine")

    engine = prepare_engine()
    meta_data = db.MetaData()

    try:
        log("Loading table...")
        with engine.connect() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema='public',
                                       extend_existing=True)
    except:
        prediction_table_loading_exception(engine)
        return {}

    t.stop()
    t.start("Statement")

    if not commands:
        commands = ["predict_capacity"]

    select_statement = select(
            PredictionTable.c.id,
            PredictionTable.c.column,
            PredictionTable.c.time_to_less,
            PredictionTable.c.time_to_full
        ).where(
        and_(
            PredictionTable.c.command.in_(commands),
        )
    )

    t.stop()
    t.start("Connection execution")

    print_counter = 0

    times_data = {}
    with engine.connect() as conn:
        try:
            log("Selecting prediction table")
            result = conn.execute(select_statement).all()
            for row in result:
                item_id      = row._mapping["id"]
                column       = row._mapping["column"]
                time_to_less = row._mapping["time_to_less"]
                time_to_full = row._mapping["time_to_full"]

                # TODO: better: filter during select
                if (item_id, column) in id_metric:

                    if print_counter < 5:
                        log(f"{print_counter} time_to_less {time_to_less}")
                        log(f"{print_counter} time_to_full {time_to_full}")
                        print_counter += 1

                    times_data[item_id] = {
                        "time_to_less": time_to_less,
                        "time_to_full": time_to_full,
                    }
        except:
            log("Problem during row selection...")
            log(select_statement)
            return 0, 0

    t.stop()
    t.summary()

    engine.dispose()

    return(times_data)


def load_prediction_times_to_fill(request):
    """
    Function reads prediction table rows that correspond to request.
    Return: saved times: time_to_less, time_to_full
    """
    engine = prepare_engine()
    meta_data = db.MetaData()

    try:
        log("Loading table...")
        with engine.connect() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema='public',
                                       extend_existing=True)
    except:
        prediction_table_loading_exception(engine)
        return {}

    select_statement = select(
            PredictionTable.c.time_to_less,
            PredictionTable.c.time_to_full
        ).where(
        and_(
            PredictionTable.c.command   == request.command,
            PredictionTable.c.frequency == request.frequency,
            PredictionTable.c.schema    == request.schema,
            PredictionTable.c.table     == request.table,
            PredictionTable.c.column    == request.metric,
            PredictionTable.c.id        == request.item_id,
            PredictionTable.c.max       == str(request.maximal_value),
        )
    )

    with engine.connect() as conn:
        try:
            log("Selecting prediction table")
            result = conn.execute(select_statement).all()[0]
        except:
            log("Problem during row selection...")
            print(select_statement)
            result = [0, 0]

    time_to_less, time_to_full = result[0], result[1]

    engine.dispose()

    return time_to_less, time_to_full

# TODO: response type
def load_prediction_response(request: PredictionRequest):
    engine = prepare_engine()
    meta_data = db.MetaData()


    try:
        log("Loading table...")
        with engine.connect() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema='public',
                                       extend_existing=True)
    except:
        prediction_table_loading_exception(engine)
        return {}

    request.show()

    select_statement = select(PredictionTable.c.response).where(
        and_(
            PredictionTable.c.command   == request.analyzer_command,
            PredictionTable.c.frequency == request.frequency,
            PredictionTable.c.schema    == request.schema,
            PredictionTable.c.table     == request.table,
            PredictionTable.c.column    == request.metric,
            PredictionTable.c.id        == request.item_id,
            PredictionTable.c.max       == str(request.maximal_value),
        )
    )

    with engine.connect() as conn:
        try:
            log("Selecting prediction table")
            result = conn.execute(select_statement).all()[0][0]
            #log(type(result))
            #result = json.loads(result)
        except:
            log("Problem during row selection...")
            print(select_statement)
            result = {}

    engine.dispose()

    return result

def load_all_prediction_table_requests() -> List[PredictionRequest]:
    """
    Function reads all prediction table requests and returns them as
    a list of requests.
    """
    requests: List[PredictionRequest] = []

    engine = prepare_engine()
    meta_data = db.MetaData()

    try:
        log("Loading table...")
        with engine.connect() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema='public',
                                       extend_existing=True)
    except:
        prediction_table_loading_exception(engine)

        return []

    select_statement = select(
        PredictionTable.c.command,
        PredictionTable.c.frequency,
        PredictionTable.c.schema,
        PredictionTable.c.table,
        PredictionTable.c.column,
        PredictionTable.c.id,
        PredictionTable.c.max,
    )
    log("Selecting prediction table")

    with engine.connect() as conn:
        try:
            log("Selecting prediction table")
            result = conn.execute(select_statement).all()
        except:
            log("Problem during row selection...")
            print(select_statement)
            result = {}

    engine.dispose()

    # TODO: use requestwork
    # TODO: move out, not dbwork
    # the following might not be necessary..
    all_keys = ['command', 'frequency', 'schema', 'table', 'column', 'id', 'max']
    for res in result:
        request_data = {}
        for used_key in all_keys:
            request_data[used_key] = str(res._mapping[used_key])
        request_data['schema'] = 'metrics'

        request = PredictionRequest(request_data)
        if request.is_valid():
            requests.append(request)
        else:
            print(f"INVALID request in DB: {request_data}")

    return requests

def delete_prediction_table():
    #engine = prepare_engine()
    #meta_data = db.MetaData()
    try:
        engine, meta_data = start_engine_and_metadata() # use for now, only for delete, takes a long time TODO

        # explicit bind + begin(): SQLAlchemy 2.0 has no bound metadata and connect() no longer autocommits
        with engine.begin() as conn:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                       meta_data,
                                       autoload_with=conn,
                                       schema='public',
                                       extend_existing=True)
            PredictionTable.drop(conn)
            meta_data.reflect(bind=conn, extend_existing=True)

        try:
            with engine.begin() as conn:
                PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                           meta_data,
                                           autoload_with=conn,
                                           schema='public',
                                           extend_existing=True)
                PredictionTable.drop(conn)
                meta_data.reflect(bind=conn, extend_existing=True)
        except:
            log("No table found")

        engine.dispose()

    except:
        traceback.print_exc()


#
# METRICS TIMESERIES
#
def metrics_data(table, metric, item_id, time_name="time", reuse_conn=False, conn=""):
    """
    OUT: ts in 2xN matrix
    Usage of psycopg2 makes query execution 10x faster
    """
    if reuse_conn:
        return psycopg2_db_data_reuse_conn(conn,"metrics", table, metric, item_id, time_name)
    else:
        return psycopg2_db_data("metrics", table, metric, item_id, time_name)
    """
    data_timer = timing.Timer(f"Load metric - {table}")
    data_timer.start("Engine")

    engine = prepare_engine()
    meta_data = db.MetaData()

    data_timer.restart("ORM: loading table")

    try:
        log("Loading table...")
        with engine.connect() as conn:
            ViewTable = Table(
                f"{table}", meta_data,
                Column(f'{time_name}', DateTime(timezone=True)),
                Column(f'{metric}', String),
                Column('item_id', String),
                schema='metrics',
            )
    except:
        log("Problem during table load...")
        return {}

    data_timer.restart("Select - make query")

    #now = datetime.datetime.now()
    #start_date = now-datetime.timedelta(days=62)

    try:
        #import datetime
        #import time
        # sqlalchemy < 2.0
        query = select([ViewTable.c[time_name], ViewTable.c[metric]]).where(
            ViewTable.c.item_id   == item_id,
            #ViewTable.c[time_name] > datetime.date.fromtimestamp(time.time()-86400*5)
        )
    except:
        query = select(ViewTable.c[time_name, metric]).where(
            ViewTable.c.item_id   == item_id,
        )

    data_timer.restart("Select - exec or else - engine")


    with engine.connect() as conn:
        data_timer.restart("Select - exec or else")

        try:
            log("Selecting prediction table")
            # TODO: optimize: first call takes long
            result = conn.execute(query).all()

            #data_timer.restart("Select - #2 exec or else")
            #result = conn.execute(query).all()

            # alternative:
            #result = psycopg2_execute_query(query)
            data_timer.restart("Prepare response")
            result = prepare_ts_from_response(result)
        except:
            log("Problem during row selection...")
            print(query)
            result = {}
        data_timer.restart("Select - just a check")

        User = Table(
            "object_items",
            meta_data,
            #Column('item_id', String),
            autoload_with=conn,
            schema='public',
            extend_existing=True
        )
        with Session(engine) as session:
            try:
                row_exists = session.query(exists().where(
                    and_(
                        User.c.item_id == item_id,
                    )
                )).scalar()
            except:
                row_exists = False
            print(f"------------------> {row_exists}")
    data_timer.restart("Engine disposal")

    engine.dispose()

    data_timer.stop()
    data_timer.summary()

    return result
    """

#
# CHECKS
#
def does_row_exist(request: PredictionRequest):
    engine = prepare_engine()
    meta_data = db.MetaData()

    # TODO: if table exists

    with engine.connect() as conn:
        try:
            PredictionTable = Table(f"{PREDICTION_TABLE_NAME}",
                                    meta_data,
                                    autoload_with=conn,
                                    schema='public',
                                    extend_existing=True)
        except:
            prediction_table_loading_exception(engine)
            return False

    row_exists = False

    with Session(engine) as session:
        try:
            row_exists = session.query(exists().where(
                and_(
                    PredictionTable.c.command   == request.analyzer_command,
                    PredictionTable.c.frequency == request.frequency,
                    PredictionTable.c.schema    == request.schema,
                    PredictionTable.c.table     == request.table,
                    PredictionTable.c.column    == request.metric,
                    PredictionTable.c.id        == request.item_id,
                )
            )).scalar()
        except:
            row_exists = False

    engine.dispose()

    return row_exists

def prepare_ts_from_response(res):
    # TODO: find more elegant solution
    ts = [[0]*2 for i in range(len(res))]

    for i,row in enumerate(res):
        ts[i][0] = row[0] # selected as DateTime
        ts[i][1] = row[1]

        if (row[1]):
            pass

    return ts


def psycopg2_db_data(schema, table, metric, item_id, time_name="time"):
    #OUT: ts in 2xN matrix
    (db_name, db_user, db_host, db_pwd, db_port) = get_db_login(escaped=False)

    conn = psycopg2.connect(database = db_name,
                            user = db_user,
                            host = db_host,
                            password = db_pwd,
                            port = db_port)

    cursor = conn.cursor()

    query = sql.SQL("SELECT {time}, {metric} FROM {schema}.{table} WHERE item_id = %s ORDER BY {time}").format(
        time=sql.Identifier(time_name),
        schema=sql.Identifier(schema),
        metric=sql.Identifier(metric),
        table=sql.Identifier(table))

    cursor.execute(query,(item_id,))

    res = cursor.fetchall()
    conn.close()

    return res

def psycopg2_db_data_reuse_conn(conn, schema, table, metric, item_id, time_name="time"):
    #OUT: ts in 2xN matrix
    cursor = conn.cursor()

    query = sql.SQL("SELECT {time}, {metric} FROM {schema}.{table} WHERE item_id = %s ORDER BY {time}").format(
        time=sql.Identifier(time_name),
        schema=sql.Identifier(schema),
        metric=sql.Identifier(metric),
        table=sql.Identifier(table))

    cursor.execute(query,(item_id,))

    res = cursor.fetchall()

    return res

def psycopg2_connect_to_db(db_name, db_user, db_host, db_pwd, db_port):
    conn = psycopg2.connect(database = db_name,
                            user = db_user,
                            host = db_host,
                            password = db_pwd,
                            port = db_port)

    cur = conn.cursor()
    return cur

