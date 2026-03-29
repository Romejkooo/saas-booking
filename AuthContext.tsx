import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import { supabase } from '../lib/supabase';
import type { User } from '@supabase/supabase-js';

interface Tenant {
  id: string;
  name: string;
  slug: string;
  status: string;
  industry_type: string;
}

interface AuthContextType {
  user: User | null;
  tenant: Tenant | null;
  loading: boolean;
  isSuperAdmin: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, full_name: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshTenant: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [tenant, setTenant] = useState<Tenant | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchTenant = async (userId: string) => {
    const { data } = await supabase
      .from('tenants')
      .select('id, name, slug, status, industry_type')
      .eq('owner_id', userId)
      .single();
    setTenant(data || null);
  };

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchTenant(session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      if (session?.user) fetchTenant(session.user.id);
      else setTenant(null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const login = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) throw { response: { data: { error: error.message } } };
  };

  const register = async (email: string, password: string, full_name: string) => {
    const { error } = await supabase.auth.signUp({
      email, password,
      options: { data: { full_name } },
    });
    if (error) throw { response: { data: { error: error.message } } };
  };

  const logout = async () => {
    await supabase.auth.signOut();
    setTenant(null);
  };

  const refreshTenant = async () => {
    if (user) await fetchTenant(user.id);
  };

  const isSuperAdmin = user?.app_metadata?.is_super_admin === true;

  return (
    <AuthContext.Provider value={{ user, tenant, loading, isSuperAdmin, login, register, logout, refreshTenant }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth musí byť použitý vnútri AuthProvider');
  return ctx;
}
