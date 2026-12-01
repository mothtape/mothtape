export type AuditEntry = {
  actor: string;
  action: string;
  at: number;
  [detail: string]: string | number;
};

export type AuditLog = {
  record(entry: AuditEntry): void;
};
