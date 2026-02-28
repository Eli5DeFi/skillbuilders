export interface SessionData {
  sessionId: string;
  userId: string;
  createdAt: number;
  expiresAt: number;
}

export type AppVariables = {
  session: SessionData;
  userId: string;
};

export type AppEnv = { Variables: AppVariables };
