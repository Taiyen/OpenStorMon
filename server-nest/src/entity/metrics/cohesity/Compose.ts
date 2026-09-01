// Code generates MyCore object from schema, name and metrics list.
// use function prepareCoreObject
// idea to consider: 
// instead of separate metrics lists prepare hw_type JSON as { SECTION(node, cluster...): metrics_list }
// BEWARE: THIS DRAFT WAS NEITHER FULLY TESTED OR REVIEWED!

export interface MyCore {
  schema: string,
  name: string,
  columns: {
    [k: string]: any
  };
};

function getTechnologySchema(section: string): string {
  return "metrics";
}

function getMetricName(storage: string, section: string): string {

  let metricName: string = 'metrics_' + storage + '_' + section;

  return metricName;
}

function getMetricType(metric: string): string {
  // possibly use ternary isException ? exception(metric) : 'float4';
  return 'float4';
}

function getMetricNullable(metric: string): boolean {
  // possibly use ternary isException ? exception(metric) : true;
  return true;
}

// IMPORTANT: COLUMNS
function prepareColumnObject(metricNames: string[]): { [k: string]: any } {

  let collumnBase: {
    [k: string]: any
  } = {};

  collumnBase = {
    time: {
      type: 'timestamp with time zone',
      primary: true,
      nullable: false,
    },
    item_id: {
      type: String,
      primary: true,
      nullable: false,
    },
  };

  function fillColumnObject(metricNames: string[], collumnObject: {[k: string]: any}): {[k: string]: any} {
    // THIS SHOULD READ COMMON DATA
    for (let name of metricNames) {

      collumnObject[name] = { 
        type:     getMetricType(name),
        nullable: getMetricNullable(name)
      };

    }

    return collumnObject;
  }

  let collumnObject: {
    [k: string]: any
  } = fillColumnObject(metricNames, collumnBase);

  return collumnObject 
}

// IMPORTANT: CORE FUNCTION
export function prepareCoreObject(storage: string, section: string, metricNames: string[]): MyCore {

  let coreObject: MyCore = {
    schema: getTechnologySchema(section),
    name: getMetricName(storage, section),
    columns: prepareColumnObject(metricNames)
  };

  return coreObject;
}
