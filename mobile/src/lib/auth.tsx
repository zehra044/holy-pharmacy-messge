import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { api, setAuthToken, setUnauthorizedHandler } from './api';

export type Role = 'OWNER' | 'MANAGER' | 'EMPLOYEE';
export type User = { id: string; fullName: string; email: string; role: Role };
export type CustomerAccountSession = {
  id: string;
  businessId: string;
  customerId: string;
  customer: { name: string; phone: string };
  business: { name: string; currency: string };
};

const TOKEN_KEY = 'auth_token';
const ACTOR_TYPE_KEY = 'auth_actor_type';

type AuthState = {
  user: User | null;
  customerAccount: CustomerAccountSession | null;
  actorType: 'EMPLOYEE' | 'CUSTOMER' | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  loginCustomer: (businessName: string, phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [customerAccount, setCustomerAccount] = useState<CustomerAccountSession | null>(null);
  const [actorType, setActorType] = useState<AuthState['actorType']>(null);
  const [loading, setLoading] = useState(true);

  const logout = useCallback(async () => {
    setAuthToken(null);
    setUser(null);
    setCustomerAccount(null);
    setActorType(null);
    await Promise.all([
      SecureStore.deleteItemAsync(TOKEN_KEY).catch(() => {}),
      SecureStore.deleteItemAsync(ACTOR_TYPE_KEY).catch(() => {}),
    ]);
  }, []);

  // If the server ever rejects our token, end the session.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      void logout();
    });
    return () => setUnauthorizedHandler(null);
  }, [logout]);

  // On launch: restore the saved session if it is still valid.
  useEffect(() => {
    (async () => {
      try {
        const saved = await SecureStore.getItemAsync(TOKEN_KEY);
        if (saved) {
          const savedActorType =
            (await SecureStore.getItemAsync(ACTOR_TYPE_KEY)) ?? 'EMPLOYEE';
          setAuthToken(saved);
          if (savedActorType === 'CUSTOMER') {
            const res = await api<{ customerAccount: CustomerAccountSession }>(
              '/api/customer-auth/me'
            );
            setCustomerAccount(res.customerAccount);
            setActorType('CUSTOMER');
          } else {
            const res = await api<{ user: User }>('/api/auth/me');
            setUser(res.user);
            setActorType('EMPLOYEE');
          }
        }
      } catch {
        // Invalid token or server unreachable: start logged out.
        setAuthToken(null);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    const res = await api<{ token: string; user: User }>('/api/auth/login', {
      method: 'POST',
      body: { email, password },
    });
    await SecureStore.setItemAsync(TOKEN_KEY, res.token);
    await SecureStore.setItemAsync(ACTOR_TYPE_KEY, 'EMPLOYEE');
    setAuthToken(res.token);
    setUser(res.user);
    setCustomerAccount(null);
    setActorType('EMPLOYEE');
  }, []);

  const loginCustomer = useCallback(
    async (businessName: string, phone: string, password: string) => {
      const res = await api<{ token: string; customerAccount: CustomerAccountSession }>(
        '/api/customer-auth/login',
        { method: 'POST', body: { businessName, phone, password } }
      );
      await SecureStore.setItemAsync(TOKEN_KEY, res.token);
      await SecureStore.setItemAsync(ACTOR_TYPE_KEY, 'CUSTOMER');
      setAuthToken(res.token);
      setCustomerAccount(res.customerAccount);
      setUser(null);
      setActorType('CUSTOMER');
    },
    []
  );

  const value = useMemo(
    () => ({ user, customerAccount, actorType, loading, login, loginCustomer, logout }),
    [user, customerAccount, actorType, loading, login, loginCustomer, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}