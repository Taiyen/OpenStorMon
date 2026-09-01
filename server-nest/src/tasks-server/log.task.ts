import { Injectable } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { App } from '@xormon/service/configuration/App';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as readline from 'readline';


// Just a path to the logs directory
const logspath = App.LOGS_PATH;

// How many lines to keep in a single .log file
const trim_limit = 20000;
//const trim_limit = 100;

// How many levels of directories should we go (It is expected only 0 or 1 levels)
//
// For directory_level_limit = 3
//
// It will trim these logs
// server-nest/logs/xxx.log                                   - level 0 - logs directory
// server-nest/logs/power1/xxx.log                            - level 1 - for each hostcfg_id
// server-nest/logs/power1/power2/xxx.log                     - level 2 - we do not use this afaik
// server-nest/logs/power1/power2/power3/xxx.log              - level 3 - we do not use this afaik

// server-nest/logs/vmware/data/vmware_8df25c4a-9e09-444a-999b-ead34a7d7e49_17/datastore_datacenter-1001/xxx.log  - level 4 - for vmware hell
//
// But it will NOT trim the file
// server-nest/logs/power1/power2/power3/power4/power5/xxx.log       - level 5 - we do not use this afaik
const directory_level_limit = 4;

@Injectable()
export class LogTask {
  constructor() { }
  //@Cron(CronExpression.EVERY_5_MINUTES)
  //@Cron(CronExpression.EVERY_DAY_AT_10PM)
  _trimLogs() {
    trimLogs();
  }
}


export async function trimLogs(directory: string = logspath, level: number = 0, microservicesToSkip?: string[]) {
  if (level > directory_level_limit) {
    console.warn("There are some directories in logs/ that will not be trimmed due to directory_level_limit being set too low. This should't happen naturally.");
    console.warn(directory);
    return;
  }
  //console.log("start log trim task: LEVEL: "+ level + " directory: " + directory);
  const lines = fs.readdirSync(directory);
  for (const line of lines) {
    let absolute_path = directory + '/' + line;
    let file_or_directory = fs.statSync(absolute_path);
    if (microservicesToSkip && microservicesToSkip.find(ms => absolute_path.includes(ms))) {
      console.log("Skipping log trim bacause of debug mod for absolutePath: " + absolute_path)
      continue;
    }
    // If the path is a .log file, then trim the file to the number of lines defined above by trim_limit
    if (file_or_directory.isFile() && absolute_path.endsWith('.log')) {
      //console.log(absolute_path + " is a log file")
      await trimFileToLastNLines(absolute_path, trim_limit, file_or_directory.atime, file_or_directory.mtime)
    } else if (file_or_directory.isDirectory()) { // If the path is a directory, it is probably some host_cfg device with logs inside. Use recurively trimLogs() to check the directory the same way as logs/ directory.
      trimLogs(absolute_path, level + 1, microservicesToSkip)
      //console.log(absolute_path + " is a directory");
    } else if (file_or_directory.isFile() && !absolute_path.endsWith('.log')) { // Something different than .log file, e.g. .json or some .txt dump from database, ignore it.
      //console.log(absolute_path + " is a a file but not a log file. ignore it ");
    } else if (file_or_directory.isSymbolicLink()) { // Do not check symlinks due to the recursion
      //console.log(absolute_path + " is a symlink, do not trim logs outside of the default logs directory");
    }
    else {
      console.error("Unable to determine path: " + absolute_path)
    }
  }
}

function trimFile(filepath: string, limit: number) {
  const fileDescriptor = fs.openSync(filepath, 'r+');
  const linesBuffer: string[] = [];
  const buffer: Buffer[] = [];

  const readlineMachine = readline.createInterface({
    input: fs.createReadStream(filepath),
    crlfDelay: Infinity,
  });

  readlineMachine.on('line', (line) => {
    linesBuffer.push(line);

    if (linesBuffer.length > limit) {
      linesBuffer.shift();
    }
  });

  readlineMachine.on('close', () => {
    const trimmedContent = linesBuffer.join('\n') + '\n';
    const trimmedBuffer = Buffer.from(trimmedContent);

    fs.ftruncate(fileDescriptor, 0, (err) => {
      if (err) {
        console.error('Error truncating file:', err);
        fs.closeSync(fileDescriptor);
        return;
      }

      fs.write(fileDescriptor, trimmedBuffer, 0, trimmedBuffer.length, 0, (err) => {
        if (err) {
          console.error('Error writing to file:', err);
        }

        fs.closeSync(fileDescriptor);
      });
    }
    );

    console.log(`Trimmed file: ${filepath}`);
  });

  readlineMachine.on('error', (err) => {
    console.error('Error reading file:', err);
    fs.closeSync(fileDescriptor);
  });

}
async function trimFileToLastNLines(filePath: string, n: number, atime: Date, mtime: Date): Promise<void> {
  console.log(`Trimming file ${filePath} to last ${n} lines...`);
  return new Promise((resolve, reject) => {
    const tail = spawn('tail', ['-n', String(n), filePath]);

    let output = '';
    const chunks = [];
    tail.stdout.on('data', (data) => (chunks.push(data.toString())));
    tail.stderr.on('data', (data) => reject(new Error(data.toString())));

    tail.on('close', (code) => {
      if (code === 0) {
        fs.writeFileSync(filePath, "", 'utf8'); // Overwrite file with trimmed content
        for (const chunk of chunks) {
          fs.appendFileSync(filePath, chunk, 'utf8');
        }
        console.log(`Trimmed file ${filePath} to last ${n} lines`);
        fs.utimesSync(filePath, atime, mtime); // Restore original atime and mtime
        resolve();
      } else {
        reject(new Error(`tail process exited with code ${code}`));
      }
    });
  });
}