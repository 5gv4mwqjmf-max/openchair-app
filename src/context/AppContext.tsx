import { createContext, useContext, useState, ReactNode } from 'react';

type GridMode = 'dating' | 'buddy';

interface AppContextValue {
  gridMode: GridMode;
  setGridMode: (mode: GridMode) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [gridMode, setGridMode] = useState<GridMode>('dating');

  return (
    <AppContext.Provider value={{ gridMode, setGridMode }}>
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProvider');
  return ctx;
}
