import { ColumnType } from "typeorm";
import { EntityTableMap, EntityTableTypeMap } from "./confporter";
import { boolean } from "joi";


export class JsonToCsvToJsonConverter {
  static convertJsonToCsv(jsonData: any[], separator: string = ";", includeHeader = true): string {
    let csv: string = '';
    if (jsonData.length) {
      const header: any[] = Object.keys(jsonData[0]);

      if (includeHeader) {
        csv += header.join(separator) + '\n';
      }
      jsonData.forEach((item: any) => {
        const values = [];
        for (const key of header) {
          let value = item[key];
          if (!value && typeof value !== "boolean" && value !== 0) value = '';
          if (value instanceof Date) {
            value = value.toISOString();
          }
          else if (value instanceof Object) {
            value = JSON.stringify(value);
          }
          value = String(value);
          if (value.includes(separator) || value.includes("\n") || value.includes('"')) {
            value = `"${value.replace(/"/g, '""').replace(/\n/g, "")}"`;
          }
          values.push(value);
        }
        csv += `${values.join(separator)}\n`;
      });
    }
    return csv;
  }

  static convertJSOnToRawQuery(jsonData: any[], tableName: string, colsMapType: EntityTableTypeMap): string {

    const header: string[] = Object.keys(colsMapType);

    const stupidUserColumnsMaping: Record<string, string> = {
      "created": "created_at",
      "updated": "updated_at",
      "logged": "logged_at",
      "lastLoggedVersion": "last_logged_version",
      "passwordUpdatedAt": "password_updated_at",
      "passwordNeverExpires": "password_never_expires",
      "lastloggedversion": "last_logged_version",
      "passwordupdatedat": "password_updated_at",
      "passwordneverexpires": "password_never_expires"
    };

    let rawQuery: string = `INSERT INTO ${tableName} (${header.map(val => stupidUserColumnsMaping[val] || val).join(", ")}) VALUES `;

    jsonData.forEach((item: any) => {
      rawQuery += "(";
      for (const key of header) {
        let value = item[key];
        if (colsMapType[key].type === "jsonb" || colsMapType[key].type === "json") {
          rawQuery += value ? `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb, ` : colsMapType[key].isNullable ? "NULL, " : "'{}'::jsonb, ";
        } else if (colsMapType[key].type === "boolean" || colsMapType[key].type === "bool" || colsMapType[key].type === Boolean) {
          rawQuery += value && typeof value === "boolean" ? `${value ? "true" : "false"}, ` : colsMapType[key].isNullable ? "NULL, " : "false, ";
        } else if (colsMapType[key].type === Number) {
          rawQuery += value ? `${value}, ` : colsMapType[key].isNullable ? "NULL, " : "0, ";
        } else if (colsMapType[key].type === String) {
          rawQuery += value ? `'${value}', ` : colsMapType[key].isNullable ? "NULL, " : "'', ";
        }
        else if (colsMapType[key].type === "uuid") {
          rawQuery += value ? `'${value}', ` : colsMapType[key].isNullable ? "NULL, " : "'', ";
        }
        else if (colsMapType[key].type === "timestamp with time zone" || colsMapType[key].type === "timestamp" || colsMapType[key].type === Date) {
          rawQuery += value ? `'${value instanceof Date ? value.toISOString() : value}', ` : colsMapType[key].isNullable ? "NULL, " : "'', ";
        }
        else if (!value) {
          rawQuery += "NULL, ";
        }
        else {
          rawQuery += value ? `${value}, ` : colsMapType[key].isNullable ? "NULL, " : "0, ";
        }
      }
      rawQuery = rawQuery.slice(0, -2) + "), ";
    });

    return rawQuery.slice(0, -2) + ";";
  }

  static convertCsvToJson(csvData: string, separator: string = ";", colsMapType: EntityTableTypeMap): any[] {
    const objects: any[] = [];
    const lines = csvData.split('\n');
    const header = lines[0].split(separator);

    const splitCsvLine = (line: string) => {
      const regex = new RegExp(
        `(?:\"([^\"]*(?:\"\"[^\"]*)*)\"|([^${separator}]+)|)${separator}?`,
        'g'
      );
      const result = [];
      let match;
      let lastIndex = 0;
      while ((match = regex.exec(line)) && lastIndex < line.length) {
        let value = match[1] !== undefined
          ? match[1].replace(/""/g, '"')
          : (match[2] !== undefined ? match[2] : '');
        result.push(value);
        lastIndex = regex.lastIndex;
      }
      return result;
    };

    lines.slice(1).forEach((line) => {
      if (line.trim() === "") {
        return;
      }
      let object: any = {};
      const lineValues = splitCsvLine(line);
      for (let i = 0; i < header.length; i++) {
        if (colsMapType[header[i]].type === 'jsonb' || colsMapType[header[i]].type === 'json' || colsMapType[header[i]].isArray) {
          try {
            object[header[i]] = JSON.parse(lineValues[i] ? lineValues[i] : null);
          } catch (error) {
            console.dir({lineValues, type: colsMapType[header[i]]});
            console.error(error);
          }
        } else if (colsMapType[header[i]].type === "boolean" || colsMapType[header[i]].type === "bool" || colsMapType[header[i]].type === Boolean) {
          object[header[i]] = lineValues[i] === "true";
        } else if (colsMapType[header[i]].type === Number) {
          object[header[i]] = lineValues[i] !== "" && !Number.isNaN(Number(lineValues[i])) ? Number(lineValues[i]) : null;
        } else if (colsMapType[header[i]].type === String && !colsMapType[header[i]].isNullable) {
          object[header[i]] = lineValues[i] ? lineValues[i] : "";
        } else {
          object[header[i]] = lineValues[i] ? lineValues[i] : null;
        }
      }
      objects.push(object);
    });
    return objects;
  }
}