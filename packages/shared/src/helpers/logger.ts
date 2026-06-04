type LogSeverity = 'DEBUG' | 'INFO' | 'WARNING' | 'ERROR';

interface LogEntry {
  severity: LogSeverity;
  message: string;
  timestamp: string;
  [key: string]: unknown;
}

function log(severity: LogSeverity, message: string, data?: Record<string, unknown>): void {
  const entry: LogEntry = { severity, message, timestamp: new Date().toISOString(), ...data };
  const output = JSON.stringify(entry);
  if (severity === 'ERROR') console.error(output);
  else if (severity === 'WARNING') console.warn(output);
  else console.log(output);
}

export const logger = {
  debug: (message: string, data?: Record<string, unknown>) => log('DEBUG', message, data),
  info:  (message: string, data?: Record<string, unknown>) => log('INFO',  message, data),
  warn:  (message: string, data?: Record<string, unknown>) => log('WARNING', message, data),
  error: (message: string, data?: Record<string, unknown>) => log('ERROR', message, data),
};
