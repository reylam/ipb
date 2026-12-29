import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  api,
  ApiError,
  UNAUTHORIZED_EVENT,
  getStoredToken,
  setStoredToken,
  type StoreDto,
  type UserDto,
} from '@/services/api';
import type { BusinessType } from '@/lib/formatters';

interface AuthContextValue {
  user: UserDto | null;
  store: StoreDto | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (payload: {
    full_name?: string;
    email: string;
    password: string;
    phone?: string;
    store_name: string;
    business_type: BusinessType;
    city?: string;
    include_starter_catalog: boolean;
  }) => Promise<void>;
  logout: () => void;
  setStore: (store: StoreDto) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserDto | null>(null);
  const [store, setStore] = useState<StoreDto | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setIsLoading(false);
      return;
    }
    api
      .getMe()
      .then((res) => {
        if (res.user && res.store) {
          setUser(res.user);
          setStore(res.store);
        } else {
          setStoredToken(null);
        }
      })
      .catch((err) => {
        // Hanya token yang ditolak server yang dihapus; gangguan jaringan sesaat tidak mengeluarkan pengguna.
        if (err instanceof ApiError && err.status === 401) setStoredToken(null);
      })
      .finally(() => setIsLoading(false));
  }, []);

  // Token kedaluwarsa di tengah sesi: bersihkan state supaya rute terlindungi mengarahkan ke /login.
  useEffect(() => {
    const onUnauthorized = () => {
      setUser(null);
      setStore(null);
      queryClient.clear();
    };
    window.addEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, onUnauthorized);
  }, [queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await api.login({ email, password });
      setStoredToken(res.token);
      setUser(res.user);
      setStore(res.store);
      queryClient.clear();
    },
    [queryClient]
  );

  const register = useCallback(
    async (payload: Parameters<AuthContextValue['register']>[0]) => {
      const res = await api.register(payload);
      setStoredToken(res.token);
      setUser(res.user);
      setStore(res.store);
      queryClient.clear();
    },
    [queryClient]
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setStore(null);
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo(
    () => ({ user, store, isLoading, login, register, logout, setStore }),
    [user, store, isLoading, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus digunakan di dalam AuthProvider.');
  return ctx;
}
