// Plain Node, no Nest: the process manager's worker for the XBot agent.
import { spawnSync } from 'child_process';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import * as path from 'path';
import { WorkerDefinition } from '../../../process-manager/types';
import { NG_HTTPS_CERT_FILE, ngHttpsPort } from '../../configuration/NgHttps';
import { XBOT_HOST, XBOT_PORT, XBOT_TOKEN_VAR } from './pyxbot-agent.address';
import {
  XBOT_MIN_PYTHON,
  XBOT_PACKAGE_DIR,
  XBOT_HELP_URL,
  XBOT_STATUS_FILE,
  writeXbotStatus,
} from './pyxbot-agent-install';

function env(name: string): string {
  return (process.env[name] || '').trim();
}

// The XBot agent, on the fixed address Nest's chat door calls
export const PYXBOT_AGENT_NAME = 'pyxbot-agent';

// relative to the package directory (server-nest/pyxbotagent)
export const PYXBOT_AGENT_SCRIPT = 'run_service.py';

// prints the version before importing, so a too old Python is told apart from missing packages
const PYTHON_PROBE = "import sys; print('%d.%d' % sys.version_info[:2], flush=True); import uvicorn, starlette, httpx, pydantic, jsonschema";
const PYTHON_PROBE_TIMEOUT_MS = 20_000;

// new token on every manager start; never logged
export function resolvePyxbotAgentToken(): string {
  const token = randomBytes(32).toString('hex');
  process.env[XBOT_TOKEN_VAR] = token;
  return token;
}

/** Why this Python cannot run the agent, as a sentence for an administrator, or null when it can. */
export function pyxbotPythonProblem(python: string): string | null {
  const probeEnv = { ...process.env };
  delete probeEnv[XBOT_TOKEN_VAR];
  const probe = spawnSync(python, ['-c', PYTHON_PROBE], { encoding: 'utf8', timeout: PYTHON_PROBE_TIMEOUT_MS, env: probeEnv });
  const found = /^(\d+)\.(\d+)$/m.exec(probe.stdout || '');
  if (!found) {
    return `The XBot agent's Python environment does not run; recreate server-nest/pyxbotagent/.venv (see ${XBOT_HELP_URL}).`;
  }
  const [major, minor] = [Number(found[1]), Number(found[2])];
  const [needMajor, needMinor] = XBOT_MIN_PYTHON;
  if (major < needMajor || (major === needMajor && minor < needMinor)) {
    return `The XBot agent needs Python ${needMajor}.${needMinor} or newer (found ${major}.${minor}); `
      + `recreate server-nest/pyxbotagent/.venv with a newer Python (see ${XBOT_HELP_URL}).`;
  }
  // a timeout after the version is only a slow disk; the agent is started and may still come up
  if (!probe.error && probe.status !== 0) {
    return `The XBot agent's Python environment is missing packages; install server-nest/pyxbotagent/requirements.txt `
      + `into it (see ${XBOT_HELP_URL}).`;
  }
  return null;
}

/** Logs the reason and leaves it for the Settings page. */
export function skipPyxbotAgent(reason: string, statusFile: string = XBOT_STATUS_FILE): void {
  console.warn(`[Manager] pyxbot agent skipped: ${reason}`);
  writeXbotStatus('skipped', reason, statusFile);
}

// runs the package's own venv python, only gets the PYXBOT_AGENT_* vars set here; skipped (and logged) if it cannot run
export function getPyxbotAgentDefinition(
  logsPath: string,
  packageRoot: string = path.resolve(XBOT_PACKAGE_DIR),
  statusFile: string = XBOT_STATUS_FILE,
): WorkerDefinition | null {
  const python = path.join(packageRoot, '.venv/bin/python');
  const script = path.join(packageRoot, PYXBOT_AGENT_SCRIPT);
  let problem: string | null;
  if (!fs.existsSync(python)) {
    problem = `The XBot agent is not installed on this server: its Python environment is missing (see ${XBOT_HELP_URL}).`;
  } else if (!fs.existsSync(script)) {
    problem = `The XBot agent is not installed on this server: server-nest/pyxbotagent/${PYXBOT_AGENT_SCRIPT} is missing.`;
  } else {
    problem = pyxbotPythonProblem(python);
  }
  if (problem) {
    skipPyxbotAgent(problem, statusFile);
    return null;
  }

  const childEnv: Record<string, string> = {
    PYXBOT_AGENT_HOST: XBOT_HOST,
    PYXBOT_AGENT_PORT: String(XBOT_PORT),
    PYXBOT_AGENT_SERVICE_TOKEN: env(XBOT_TOKEN_VAR) || resolvePyxbotAgentToken(),
    PYXBOT_AGENT_NG_BASE_URL: `https://127.0.0.1:${ngHttpsPort(process.env.APP_PORT)}`,
    PYXBOT_AGENT_NG_CA_FILE: NG_HTTPS_CERT_FILE,
  };

  return {
    name: PYXBOT_AGENT_NAME,
    script,
    cwd: packageRoot,
    interpreter: python,
    instances: 1,
    restartDelay: 5000,
    maxRestarts: -1,
    logTimestamp: true,
    logFile: `${logsPath}/pyxbot-agent.log`,
    errorLogFile: `${logsPath}/pyxbot-agent-error.log`,
    env: childEnv,
    dropInheritedEnv: ['PYXBOT_AGENT_'],
  };
}
