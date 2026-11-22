import { installSignalDiagnostics } from './signalDiagnostics';

// Node 15+ treats an unhandled rejection like an uncaughtException and kills the process
process.on('unhandledRejection', (reason) => {
  const worker = process.env.XORMON_WORKER_NAME || 'worker';
  console.error(`[${worker}] Unhandled promise rejection:`, reason);
});

// Log who sent SIGTERM (manager reason or an external snapshot) before the app starts shutting down
installSignalDiagnostics(`${process.env.XORMON_WORKER_NAME || 'worker'}[${process.env.XORMON_PROCESS_ID ?? '?'}]`);
