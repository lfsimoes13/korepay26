import React, { useEffect, useRef } from 'react';
import { Terminal, Trash2 } from 'lucide-react';

export interface LogEntry {
  timestamp: Date;
  type: 'info' | 'success' | 'error' | 'web3';
  message: string;
}

interface LogsConsoleProps {
  logs: LogEntry[];
  onClear: () => void;
  inline?: boolean;
}

export const LogsConsole: React.FC<LogsConsoleProps> = ({ logs, onClear, inline }) => {
  const consoleRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom of logs
  useEffect(() => {
    if (consoleRef.current) {
      consoleRef.current.scrollTop = consoleRef.current.scrollHeight;
    }
  }, [logs, inline]);

  const formatTime = (date: Date): string => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  return (
    <div className="glass-card logs-card">
      <div className="logs-header">
        <div className="logs-title">
          <div className="logs-indicator" />
          <Terminal size={16} />
          <span>Console Técnico de Web3 & Privy</span>
        </div>
        <div className="logs-actions">
          <button 
            className="btn-icon" 
            title="Limpar Histórico de Logs" 
            onClick={onClear}
            style={{ padding: '6px', borderRadius: '6px' }}
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>
      
      <div className="logs-console" ref={consoleRef}>
        {logs.length === 0 ? (
          <div style={{ color: 'var(--color-text-muted)', fontSize: '12px', textAlign: 'center', padding: '10px 0' }}>
            Nenhum evento registrado ainda. Execute ações acima para ver as chamadas de Web3.
          </div>
        ) : (
          logs.map((log, index) => (
            <div key={index} className="log-line">
              <span className="log-time">[{formatTime(log.timestamp)}]</span>
              <span className={`log-type ${log.type}`}>
                {log.type.toUpperCase()}
              </span>
              <span className="log-message">{log.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
