import { App } from '@xormon/service/configuration/App';
import { logFormat } from '@xormon/service/log/Format';
import * as readline from 'readline';
import { v4 as uuidv4 } from 'uuid';
import * as winston from 'winston';
import { Crypto } from '@xormon/service/configuration/Crypto';
import * as fs from 'fs';
import { Client } from 'pg';
import { isNewerVersion } from './common/publicUrl.js';
import { resolve } from "path";
require('dotenv').config({ quiet: true });


const winstonLogger = winston.createLogger({
  format: winston.format.combine(winston.format.timestamp(), logFormat),
  transports: [
    new winston.transports.File({ filename: App.LOGS_PATH + '/verify-error.log', level: 'error' }),
    new winston.transports.File({ filename: App.LOGS_PATH + '/verify.log' }),
  ],
});

//NG install check node an pm2
const TSDB_MIN_VERSION = '2.9.1';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

rl.on('SIGINT', () => {
  cleanUp(1);
});

process.on('SIGINT', () => {
  cleanUp(1);
});

function cleanUp(ret) {
  console.log('\nExiting verify.ts...');
  winstonLogger.log("info", 'Exiting verify.ts...');
  rl.close();
  process.exit(ret);
}

//APP SETUP
async function checkLogsPath() {
  const ROOT_PATH = App.ROOT_PATH;
  const LOGS_PATH = App.LOGS_PATH;

  await fs.writeFileSync(ROOT_PATH + "/server-nest/path.json", JSON.stringify({
    LOGS_PATH: LOGS_PATH
  }));
}

async function migration(silent = false) {
  const { spawn, exec } = require('child_process');

  if (!silent) {
    console.log('Running migrations...');
  }
  winstonLogger.log("info", 'Running migrations...');
  const child = exec('npm run typeorm:migration:run');

  process.stdin.pipe(child.stdin);

  for await (const data of child.stdout) {
    if (!silent) {
      console.log(`${data}`);
    }
    winstonLogger.log("info", `${data}`);
  }
}

interface AppInfo {
  DOCKER: boolean | (1 | 0);
  NODE_ENV: string;
  APP_PORT: string;
  APP_DEBUG: string;
  APP_FORCE_MICROSERVICES: string;
  APP_TIMEZONE: string;
  MS_PORT_PREFIX: string;
  UUID_NAMESPACE: string;
  UUID_BACKEND: string;
  APP_SECRET: string;
  CA_CERT: string,
  CLIENT_KEY: string,
  CLIENT_CERT: string,
}

interface DatabaseInfo {
  DB_USERNAME: string;
  DB_HOST: string;
  DB_PASSWORD: string;
  DB_PORT: number;
  DB_DATABASE: string;
}



class Config {
  public name: string = '.env';

  public isOk: boolean;
  public exists: boolean;
  public passStoredDecrypted: boolean = false;
  public createdDatabase: boolean = false;

  public additionalProperties: any[] = [];

  public appInfo: AppInfo = {
    DOCKER: undefined,
    NODE_ENV: undefined,
    APP_PORT: undefined,
    APP_DEBUG: undefined,
    APP_FORCE_MICROSERVICES: undefined,
    APP_TIMEZONE: undefined,
    MS_PORT_PREFIX: undefined,
    UUID_NAMESPACE: undefined,
    UUID_BACKEND: undefined,
    APP_SECRET: undefined,
    CA_CERT: undefined,
    CLIENT_KEY: undefined,
    CLIENT_CERT: undefined,
  };

  public databaseInfo: DatabaseInfo = {
    DB_USERNAME: undefined,
    DB_HOST: undefined,
    DB_PASSWORD: undefined,
    DB_PORT: undefined,
    DB_DATABASE: undefined,
  };

  constructor(name: string) {
    this.name = name;
  }


  async initialize() {
    for (const property of Object.keys(this.appInfo)) {
      this.appInfo[property] = process.env[property];
    }

    for (const property of Object.keys(this.databaseInfo)) {
      this.databaseInfo[property] = process.env[property];
    }

    this.exists = this.fileExists();
    this.isOk = (this.exists && this.databaseInfo.DB_USERNAME) ? true : false;

    if (!this.appInfo.APP_SECRET && this.isOk) {
      this.appInfo.APP_SECRET = uuidv4();
      this.missingPropertiesToAdd({ APP_SECRET: this.appInfo.APP_SECRET });
      this.passStoredDecrypted = true;
    }
    if (!this.appInfo.NODE_ENV && this.isOk) {
      this.missingPropertiesToAdd({ NODE_ENV: "production" });
    }

    await this.addAdditionalProperties();

    if (!this.exists && this.appInfo.DOCKER) {
      this.passStoredDecrypted = true;
    }

    if (this.exists) {
      if (this.passStoredDecrypted) {
        if (this.databaseInfo.DB_PASSWORD) {
          await this.changePassword(this.databaseInfo.DB_PASSWORD);
        }
      } else {
        let pass = await Crypto.decrypt(this.databaseInfo.DB_PASSWORD, this.appInfo.APP_SECRET);

        if (this.databaseInfo.DB_PASSWORD && (!pass || pass === "")) { //password previously stored decrypted
          await this.changePassword(this.databaseInfo.DB_PASSWORD);
        } else if (pass && pass !== "") {
          this.databaseInfo.DB_PASSWORD = pass;
        }
      }
    }


    return this;
  }

  missingPropertiesToAdd(property) {
    this.additionalProperties.push(property);
  }

  fileExists() {
    return fs.existsSync(this.name);
  }

  appendToFile(file, text) {
    try {
      fs.writeFileSync(file, text, { flag: 'a+', mode: 0o640 });
      if ((fs.statSync(file).mode & 0o777) !== 0o640) {
        fs.chmodSync(file, 0o640);
      }
      winstonLogger.log("info", 'Created file.');
    } catch (err) {
      console.log(err);
    }

  }

  writeToFile(file, text) {
    try {
      fs.writeFileSync(file, text, { flag: 'w', mode: 0o640 });
      fs.chmodSync(file, 0o640);
      winstonLogger.log("info", 'Created file.');
    } catch (err) {
      console.log(err);
      cleanUp(1);
    }
  }

  async incorrectPassword() {
    console.log('\n' + 'Incorrect password!');
    let newInfo = await getInfo('passwdchange');

    if (newInfo.DB_PASSWORD) {
      return this.changePassword(newInfo.DB_PASSWORD);
    }
    return {
      returnValue: false,
    };
  }

  readFile(file) {
    let text = fs.readFileSync(file, 'utf8');

    return text;
  }

  async changePassword(newPassword: string) {
    let encrypted = await Crypto.encrypt(newPassword, this.appInfo.APP_SECRET);
    if (this.exists) {
      let text = this.readFile(this.name);
      let regex = /(?<=DB_PASSWORD=)(.*?)(?=\n)/g;
      let newText = text.replace(regex, encrypted);
      await this.writeToFile(this.name, newText);
    }
    return {
      returnValue: true,
      plain: newPassword,
      encrypted: encrypted
    };
  }

  async addAdditionalProperties() {
    if (this.additionalProperties.length < 1) {
      return;
    }

    let text = "";
    for (let property of this.additionalProperties) {
      for (const key of Object.keys(property)) {
        text += '\n' + key + '=' + property[key] + '\n';
      }
    }
    this.additionalProperties = [];

    await this.appendToFile(this.name, text);
  }

  async createEnv() {
    let appInfo = {
      NODE_ENV: this.appInfo.NODE_ENV ? this.appInfo.NODE_ENV : 'production',
      APP_PORT: this.appInfo.APP_PORT ? this.appInfo.APP_PORT : (this.appInfo.APP_PORT ? this.appInfo.APP_PORT : 8443),
      APP_DEBUG: this.appInfo.APP_DEBUG ? this.appInfo.APP_DEBUG : false,
      APP_FORCE_MICROSERVICES: this.appInfo.APP_FORCE_MICROSERVICES ? this.appInfo.APP_FORCE_MICROSERVICES : true,
      APP_TIMEZONE: this.appInfo.APP_TIMEZONE ? this.appInfo.APP_TIMEZONE : 'Europe/Prague',
    };

    let uuids = {
      UUID_NAMESPACE: this.appInfo.UUID_NAMESPACE ? this.appInfo.UUID_NAMESPACE : uuidv4(),
      UUID_BACKEND: this.appInfo.UUID_BACKEND ? this.appInfo.UUID_BACKEND : uuidv4(),
      APP_SECRET: this.appInfo.APP_SECRET ? this.appInfo.APP_SECRET : uuidv4(),
    };

    let database = {
      DB_USERNAME: this.databaseInfo.DB_USERNAME,
      DB_HOST: this.databaseInfo.DB_HOST,
      DB_PASSWORD: this.passStoredDecrypted ? await Crypto.encrypt(this.databaseInfo.DB_PASSWORD, uuids.APP_SECRET) : this.databaseInfo.DB_PASSWORD,
      DB_PORT: this.databaseInfo.DB_PORT,
      DB_DATABASE: this.databaseInfo.DB_DATABASE,
    };

    let wholeArr = [].concat([appInfo, uuids, database]);

    let text = '';
    for (let section of wholeArr) {
      for (const element in section) {
        section[element];
        text += element + '=' + section[element] + '\n';
      }

      text += '\n';
    }

    await this.appendToFile(this.name, text);
  }
}




//# permits node binary to use privilleged ports (< 1024)
//# used in pm2-xormon.service ExecStartPre via /etc/systemd/system/pm2-xormon.service.d/override.conf
//
//NODEJS_BINARY=`which node`
//ESTIMATED_CAPS='cap_net_bind_service=ep'
//EFFECTIVE_CAPS=`getcap $NODEJS_BINARY 2>/dev/null`
//
//if ! [[ $EFFECTIVE_CAPS =~ $ESTIMATED_CAPS ]]; then
//  echo "Fixing $NODEJS_BINARY port capabilities" >&2
//  setcap 'cap_net_bind_service=+ep' $NODEJS_BINARY
//fi

function hasAccessToPrivatePorts() {
  const estimated_caps = 'cap_net_bind_service=ep';

  // capability granted to the process itself (e.g. systemd AmbientCapabilities), CAP_NET_BIND_SERVICE is bit 10
  try {
    const capEff = fs.readFileSync('/proc/self/status', 'utf-8').match(/^CapEff:\s*([0-9a-f]+)/m);
    if (capEff && (BigInt('0x' + capEff[1]) & (1n << 10n))) {
      return true;
    }
  } catch (error) {
    const msg = `Couldn't read process capabilities from /proc/self/status (${error.message}), checking the node binary with 'getcap' instead.`;
    console.log(msg);
    winstonLogger.log("info", msg);
  }

  const execSync = require('child_process').execSync;

  const nodejs_binary = execSync('readlink -f $(which node)', { encoding: 'utf-8' }).replace(/\r?\n|\r|\s/g, "");

  //not sure about this nested trycatch business, but it will do for now
  let effective_caps;
  try {
    effective_caps = execSync(`/usr/bin/getcap ${nodejs_binary} 2>/dev/null`, { encoding: 'utf-8' });
  } catch (error) {
    try {
      effective_caps = execSync(`/usr/sbin/getcap ${nodejs_binary} 2>/dev/null`, { encoding: 'utf-8' });
    } catch (error) {
      console.log("Couldn't find 'getcap', assuming it cannot run on privileged ports.");
      winstonLogger.log("info", "Couldn't find 'getcap', assuming it cannot run on privileged ports.");

      return false;
    }
  }

  if (!effective_caps.includes(estimated_caps)) {
    return false;
  } else {
    return true;
  }
}

async function question(elm, defaultVal) {
  return new Promise((resolve, reject) => {
    rl.question(elm, (answer) => {
      if (answer === "") {
        resolve(defaultVal);
      }
      resolve(answer);
    });
  });
}

async function getSection(infoToGet, importance: 'required' | 'optional') {
  if (importance === 'required') {
    console.log('\nPlease, input the ' + importance + ' information. Default info will be entered if left empty\n');
  } else if (importance === 'optional') {
    console.log('Feel free to either input the ' + importance + ' information or leave blank\n');
  }

  for (const element in infoToGet) {
    let defaultVal = infoToGet[element].toString();
    let answer;
    let counter = 0;
    do {
      counter++;
      if (counter >= 10) {
        console.log("You cannot be serious about this, enter a password or press ctrl+c to end the setup.");
      }
      answer = await question(element + '[' + defaultVal + ']= ', defaultVal);
    } while (counter < 12 && answer.toString() === "" && importance === "required");

    infoToGet[element] = answer.trim();
  }

  return infoToGet;
}


async function getInfo(predefined: string) {
  let infoArray = [];

  if (predefined === "appport") {
    let infoBody = {
      APP_PORT: hasAccessToPrivatePorts() ? 443 : 8443,
    };

    let dbInfoSection = await getSection(infoBody, 'required');
    infoArray.push(dbInfoSection);

  } else if (predefined == "db") {
    let infoBody = {
      DB_HOST: '127.0.0.1',
      DB_PORT: '5432',
      DB_USERNAME: 'postgres',
      DB_DATABASE: 'xormon',
      DB_PASSWORD: '',
    };

    let dbInfoSection = await getSection(infoBody, 'required');
    infoArray.push(dbInfoSection);

  } else if (predefined == "passwdchange") {
    let infoBody = {
      DB_PASSWORD: '',
    };
    let answer = await question('\nDo you want to change the password?(y)\n', "");

    if (answer.toString().toLowerCase() === 'y') {
      let dbInfoSection = await getSection(infoBody, 'required');
      infoArray.push(dbInfoSection);
    }
  }

  //let smtpInfo = {
  //  MAIL_SMTP: null,
  //  MAIL_USER: null,
  //  MAIL_PASS: null,
  //  MAIL_PORT: null,
  //  MAIL_SECURE: null,
  //};

  //let answer = await question(rl, '\nDo you want to set up SMTP information?(y)\n',"");

  //if (answer.toString().toLowerCase() == 'y') {
  //  let smtpInfoSection = await getSection(rl, smtpInfo, 'optional');
  //  infoArray.push(smtpInfoSection);
  //}

  return infoArray[0];
}

async function checkPublicUrl(publicUrl: string) {
  const { setPublicUrlToUI } = await import("./common/publicUrl.js");

  try {
    if (publicUrl !== undefined) {
      await setPublicUrlToUI(publicUrl);
    }
  } catch (e) {
    console.error("[PublicUrlSet] error: " + e);
    winstonLogger.log("error", "[PublicUrlSet] error: " + e);
  }
}


//DATABASE functions

async function connectToDatabase(config: Config, DATABASE: string, suppress?: boolean): Promise<{ returnValue: boolean, message: string, dbConnection?: Client; }> {
  if (!config.databaseInfo.DB_PASSWORD || config.databaseInfo.DB_PASSWORD == "") {
    return {
      message: "Incorrect non-existing password - authentication failed",
      returnValue: false
    };
  }
  try {
    const client = new Client({
      user: config.databaseInfo.DB_USERNAME,
      host: config.databaseInfo.DB_HOST,
      password: config.databaseInfo.DB_PASSWORD,
      port: config.databaseInfo.DB_PORT,
      database: DATABASE,
      ssl: config.appInfo.CA_CERT ? {
        rejectUnauthorized: false,
        ca: fs.readFileSync(config.appInfo.CA_CERT).toString(),
        key: fs.readFileSync(config.appInfo.CLIENT_KEY).toString(),
        cert: fs.readFileSync(config.appInfo.CLIENT_CERT).toString(),
      } : undefined
    });

    await client.connect();

    if (!suppress) {
      console.log(`Connection to database ${DATABASE} was successful!`);
    }

    return {
      message: 'OK',
      returnValue: true,
      dbConnection: client
    };
  } catch (error) {

    if (!suppress) {
      winstonLogger.log("error",
        '\nERROR: Database connection denied. Used credentials:\n' +
        '\nDB_HOST=' + config.databaseInfo.DB_HOST +
        '\nDB_PORT=' + config.databaseInfo.DB_PORT +
        '\nDB_USERNAME=' + config.databaseInfo.DB_USERNAME +
        '\nDB_DATABASE=' + DATABASE +
        '\n'
      );
      console.log(
        '\nERROR: Database connection denied. Used credentials:\n' +
        '\nDB_HOST=' + config.databaseInfo.DB_HOST +
        '\nDB_PORT=' + config.databaseInfo.DB_PORT +
        '\nDB_USERNAME=' + config.databaseInfo.DB_USERNAME +
        '\nDB_DATABASE=' + DATABASE +
        '\n'
      );
    }
    let err = error.toString().split('\n');
    console.log('\n' + err[0]);
    winstonLogger.log("error", '\n' + err[0]);

    return {
      message: err[0],
      returnValue: false
    };
  }
}

async function checkForDatabase(dbCon: Client, dbToCheck: string) {
  console.log('\n' + 'Looking for database ' + dbToCheck);

  const result = await dbCon.query("SELECT datname FROM pg_catalog.pg_database where datname ='" + dbToCheck + "';");

  if (result && result.rows && result.rows.length > 0) {
    return true;
  } else {
    return false;
  }
}

async function checkDatabaseVersion(dbCon: Client) {
  const result = await dbCon.query("SELECT default_version, installed_version FROM pg_available_extensions where name = 'timescaledb';");

  if (result.rows[0].installed_version !== undefined && (result.rows[0].installed_version === TSDB_MIN_VERSION || isNewerVersion(TSDB_MIN_VERSION, result.rows[0].installed_version))) {
    return true;
  } else {
    console.log("Update your TimescaleDB");
    console.log("Your TSDB default version:   " + result.rows[0].default_version);
    console.log("Your TSDB installed version: " + result.rows[0].installed_version);
    console.log("Lowest supported version:    " + TSDB_MIN_VERSION);
    return false;
  }
}

async function checkTimescaleDBLicense(dbCon: Client) {
  const result = await dbCon.query("show timescaledb.license;");
  if (result.rows[0]["timescaledb.license"] === "timescale") {
    return true;
  } else {
    console.log("********** ERROR **********");
    console.log("You are using the wrong version of TimescaleDB.");
    console.log("XorMon requires TimescaleDB Community Edition");
    console.log("It is not possible to use the open-source version distributed under the Apache license...");
    console.log("Your TimescaleDB version: " + result.rows[0]["timescaledb.license"]);
    console.log("Check product docu for more https://xormon.com/install-linux.php or contact us via support@xorux.com");
    return false;
  }
}

async function dbReadyCheck(dbCon) {
  await dbCon.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";');
  await dbCon.query('CREATE EXTENSION IF NOT EXISTS timescaledb;');
  await dbCon.query('CREATE SCHEMA IF NOT EXISTS metrics;');

  if (! await checkDatabaseVersion(dbCon)) {
    return false;
  }

  if (! await checkTimescaleDBLicense(dbCon)) {
    return false;
  }

  return true;
}

async function createDatabase(dbCon: Client, DB: string) {
  try {
    await dbCon.query('CREATE DATABASE "' + DB + '"');
    return true;
  } catch (error) {
    let err = error.toString().split('\n');
    console.log('\n' + err[0]);
    winstonLogger.log("error", err[0]);
    return false;
  }
}

async function databaseSetUp(config: Config) {

  let keepAsking: boolean = true;
  let max = 5;
  let numberOfRetries = 0;
  let adminConnection: Client;

  while (keepAsking && numberOfRetries <= max) {
    adminConnection = await connectToDatabase(
      config,
      "postgres",
      false
    );

    if (!adminConnection || adminConnection?.message.includes("ECONNREFUSED")) {
      console.error("\n\nDatabase is refusing connections.");
      console.error("Check if the database is up by running the following command:");
      console.error("systemctl status 'postgresql*'");

      winstonLogger.log("error", "[verify] error: Couldn't connect to a database");

      return 0;
    }
    if (adminConnection?.message.includes("authentication failed")) {
      let passwordInfo;
      if (!config.appInfo.DOCKER) {
        passwordInfo = await config.incorrectPassword();
      } else {
        passwordInfo = {
          plain: config.databaseInfo.DB_PASSWORD,
          returnValue: 1
        };
      }
      if ('returnValue' in passwordInfo && passwordInfo.returnValue) {
        config.databaseInfo.DB_PASSWORD = passwordInfo.plain;
        adminConnection = await connectToDatabase(
          config,
          "postgres",
          false
        );
      } else {
        keepAsking = false;
      }

    }

    if (!adminConnection || !adminConnection.returnValue) {
      console.error("\n\n Cannot connect to the database");
      console.error(adminConnection?.message);

      winstonLogger.log("error", `[verify] error: Couldn't connect to a database ${adminConnection?.message}`);

      return 0;
    }

    numberOfRetries++;

    if (adminConnection && adminConnection.returnValue) {
      keepAsking = false;
    }
  }

  let customDbExists = await checkForDatabase(adminConnection.dbConnection, config.databaseInfo.DB_DATABASE);
  if (!customDbExists) {
    let dbCreated = await createDatabase(adminConnection.dbConnection, config.databaseInfo.DB_DATABASE);
    if (!dbCreated) {
      return 0;
    }

    config.createdDatabase = true;
  }

  let customDb = await connectToDatabase(config, config.databaseInfo.DB_DATABASE, false);
  await adminConnection.dbConnection.end();


  if (customDb.returnValue) {
    let customDbCon = customDb.dbConnection;

    let isReady = await dbReadyCheck(customDbCon);

    customDbCon.end();

    if (isReady) {

      if (!config.isOk) {
        await config.createEnv();
      }

      if (!customDbExists && !config.appInfo.DOCKER) {
        const postUpgradeScriptPath = resolve('./dist') + '/post-upgrade.js';
        if (fs.existsSync(postUpgradeScriptPath)) {
          try {
            console.log("Running post-upgrade script...");
            winstonLogger.log("info", "Running post-upgrade script...");
            const { spawn, execSync } = require('child_process');

            const buffer = execSync(`node ${postUpgradeScriptPath}`);
            const message = buffer.toString();
            if (message) {
              console.log(`Post-upgrade script output: ${message}`);
              winstonLogger.log("info", `Post-upgrade script output: ${message}`);
            }
          } catch (error) {
            console.error(`Error running post-upgrade script: ${error}`);
            winstonLogger.log("error", `Error running post-upgrade script: ${error}`);
          }
        }
      }

      const silent = (customDbExists && config.appInfo.NODE_ENV.toLowerCase().includes('prod')) ? true : false;
      const maxRetries = 3;
      for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
          await migration(silent);
          break;
        } catch (error) {
          const err = error.toString().split('\n');
          const isStreamError = error.toString().includes('ERR_STREAM_PREMATURE_CLOSE');
          if (isStreamError && attempt < maxRetries) {
            winstonLogger.log("warn", `Migration stream error on attempt ${attempt}, retrying in 2s...`);
            await new Promise(resolve => setTimeout(resolve, 2000));
            continue;
          }
          if (!silent) {
            console.log('\n' + 'Migration failed with an error: ' + err);
          }
          winstonLogger.log("error", 'Migration failed with an error: ' + err);
          return 0;
        }
      }

      return 1;
    } else {
      return 0;
    }
  } else {
    console.log("Couldn't connect to database " + config.databaseInfo.DB_DATABASE);
    winstonLogger.log("error", "Couldn't connect to database " + config.databaseInfo.DB_DATABASE);

    return 0;
  }
}







async function checkEnv() {

  await checkLogsPath();

  const config = await new Config('.env').initialize();

  if (!config.isOk && !(config.appInfo.DOCKER)) {
    let appInfoArray = await getInfo("appport");
    config.appInfo.APP_PORT = appInfoArray.APP_PORT;

    let infoArray = await getInfo("db");
    config.databaseInfo = {
      DB_USERNAME: infoArray.DB_USERNAME,
      DB_HOST: infoArray.DB_HOST,
      DB_PASSWORD: infoArray.DB_PASSWORD,
      DB_PORT: infoArray.DB_PORT,
      DB_DATABASE: infoArray.DB_DATABASE,
    };
    config.passStoredDecrypted = true;
  }


  if (!process.env.DOCKER && (+config.appInfo.APP_PORT < 1024 && !hasAccessToPrivatePorts())) {
    const message = `
      !!!!!!!!!!!!!!!!!
      Error: XorMon UI cannot start up as nodejs binary was changed
      Fix it by this under root:
          su - root
          setcap 'cap_net_bind_service=+ep' \`readlink -f $(which node)\`

      Then restart XorMon:
          su - xormon
          cd xormon-ng
          ./xormon.sh restart
      !!!!!!!!!!!!!!!!!
    `;
    console.log(message);

    cleanUp(1);
  }

  if (config.appInfo.MS_PORT_PREFIX && (+config.appInfo.MS_PORT_PREFIX < 3 || +config.appInfo.MS_PORT_PREFIX > 64)) {
    console.log("Microservice port prefix: " + config.appInfo.MS_PORT_PREFIX + " is out of range (3-64)");
    winstonLogger.log("error", "Microservice port prefix: " + config.appInfo.MS_PORT_PREFIX + " is out of range (3-64)");

    cleanUp(1);
  }

  if (process.env.DOCKER && !config.appInfo.APP_SECRET) {
    console.log("APP_SECRET is not configured. Can't proceed.");
    winstonLogger.log("error", "APP_SECRET is not configured. Can't proceed.");

    cleanUp(1);
  }

  if (! await databaseSetUp(config)) {
    cleanUp(1);
  }

  try {
    const { getPublicUrl, setPublicUrlToSourceMaps } = await import("./common/publicUrl.js");
    const publicUrl = await getPublicUrl();
    if (!config.exists || config.createdDatabase) {
      checkPublicUrl(publicUrl);
    }
    await setPublicUrlToSourceMaps(publicUrl);
  } catch (e) {
    console.error("[setPublicUrlToSourceMaps] error: " + e);
    winstonLogger.log("error", "[setPublicUrlToSourceMaps] error: " + e);
  }


  cleanUp(0);
}

checkEnv();

