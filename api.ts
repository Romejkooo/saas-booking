// Supabase API helpers — nahradzuje starý axios klient

import { supabase } from './supabase';

// ── AUTH ────────────────────────────────────
export const authApi = {
  login: (email: string, password: string) =>
    supabase.auth.signInWithPassword({ email, password }),
  register: (email: string, password: string, full_name: string) =>
    supabase.auth.signUp({ email, password, options: { data: { full_name } } }),
  logout: () => supabase.auth.signOut(),
  getUser: () => supabase.auth.getUser(),
};

// ── TENANTS ─────────────────────────────────
export const tenantApi = {
  getMyTenant: async (userId: string) => {
    const { data, error } = await supabase
      .from('tenants')
      .select('*')
      .eq('owner_id', userId)
      .single();
    if (error) throw error;
    return data;
  },
  create: async (payload: any, userId: string) => {
    const { data, error } = await supabase
      .from('tenants')
      .insert({ ...payload, owner_id: userId })
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  update: async (id: string, payload: any) => {
    const { data, error } = await supabase
      .from('tenants')
      .update({ ...payload, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  checkSlug: async (slug: string) => {
    const { data } = await supabase
      .from('tenants')
      .select('id')
      .eq('slug', slug)
      .maybeSingle();
    return { available: !data, slug };
  },
};

// ── SERVICES ────────────────────────────────
export const serviceApi = {
  list: async (tenantId: string) => {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('tenant_id', tenantId)
      .order('category').order('name');
    if (error) throw error;
    return data;
  },
  create: async (payload: any, tenantId: string) => {
    const { data, error } = await supabase
      .from('services')
      .insert({ ...payload, tenant_id: tenantId })
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  update: async (id: string, payload: any) => {
    const { data, error } = await supabase
      .from('services')
      .update(payload)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  remove: async (id: string) => {
    const { error } = await supabase.from('services').delete().eq('id', id);
    if (error) throw error;
  },
};

// ── EMPLOYEES ───────────────────────────────
export const employeeApi = {
  list: async (tenantId: string) => {
    const { data, error } = await supabase
      .from('employees')
      .select(`*, employee_services(service_id, services(id, name))`)
      .eq('tenant_id', tenantId)
      .order('full_name');
    if (error) throw error;
    return data;
  },
  create: async (payload: any, tenantId: string) => {
    const { service_ids, ...rest } = payload;
    const { data, error } = await supabase
      .from('employees')
      .insert({ ...rest, tenant_id: tenantId })
      .select()
      .single();
    if (error) throw error;
    if (service_ids?.length) {
      await supabase.from('employee_services').insert(
        service_ids.map((sid: string) => ({ employee_id: data.id, service_id: sid }))
      );
    }
    // Default working hours Po-Pi
    const hours = Array.from({ length: 7 }, (_, i) => ({
      employee_id: data.id,
      day_of_week: i,
      start_time: '09:00',
      end_time: '17:00',
      is_working: i >= 1 && i <= 5,
    }));
    await supabase.from('working_hours').insert(hours);
    return data;
  },
  update: async (id: string, payload: any) => {
    const { service_ids, ...rest } = payload;
    const { data, error } = await supabase
      .from('employees')
      .update(rest)
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    if (service_ids !== undefined) {
      await supabase.from('employee_services').delete().eq('employee_id', id);
      if (service_ids.length) {
        await supabase.from('employee_services').insert(
          service_ids.map((sid: string) => ({ employee_id: id, service_id: sid }))
        );
      }
    }
    return data;
  },
  remove: async (id: string) => {
    const { error } = await supabase.from('employees').delete().eq('id', id);
    if (error) throw error;
  },
};

// ── BOOKINGS ────────────────────────────────
export const bookingApi = {
  list: async (tenantId: string, filters: { date?: string; status?: string } = {}) => {
    let q = supabase
      .from('bookings')
      .select(`*, services(name, duration_minutes, price), employees(full_name)`)
      .eq('tenant_id', tenantId)
      .order('booking_date').order('start_time');
    if (filters.date) q = q.eq('booking_date', filters.date);
    if (filters.status) q = q.eq('status', filters.status);
    const { data, error } = await q;
    if (error) throw error;
    return data?.map(b => ({
      ...b,
      service_name: b.services?.name,
      employee_name: b.employees?.full_name,
    }));
  },
  stats: async (tenantId: string) => {
    const today = new Date().toISOString().split('T')[0];
    const [total, todayRes, revenue, upcoming] = await Promise.all([
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId),
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('booking_date', today).neq('status', 'cancelled'),
      supabase.from('bookings').select('total_price').eq('tenant_id', tenantId).eq('payment_status', 'paid'),
      supabase.from('bookings').select('id', { count: 'exact', head: true }).eq('tenant_id', tenantId).eq('status', 'confirmed').gte('booking_date', today),
    ]);
    const totalRevenue = revenue.data?.reduce((s, b) => s + (parseFloat(b.total_price) || 0), 0) ?? 0;
    return {
      total_bookings: total.count ?? 0,
      today_bookings: todayRes.count ?? 0,
      total_revenue: totalRevenue,
      upcoming_bookings: upcoming.count ?? 0,
    };
  },
  updateStatus: async (id: string, status: string) => {
    const { data, error } = await supabase
      .from('bookings')
      .update({ status, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single();
    if (error) throw error;
    return data;
  },
  remove: async (id: string) => {
    const { error } = await supabase.from('bookings').delete().eq('id', id);
    if (error) throw error;
  },
};

// ── PUBLIC (booking widget) ──────────────────
export const publicApi = {
  getSalon: async (slug: string) => {
    const { data, error } = await supabase
      .from('tenants')
      .select('id, name, slug, industry_type, description, logo_url, primary_color, secondary_color, email, phone, address')
      .eq('slug', slug)
      .eq('status', 'active')
      .single();
    if (error) throw error;
    return data;
  },
  getServices: async (tenantId: string) => {
    const { data, error } = await supabase
      .from('services')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('category').order('name');
    if (error) throw error;
    return data;
  },
  getEmployees: async (tenantId: string, serviceId?: string) => {
    if (serviceId) {
      const { data, error } = await supabase
        .from('employee_services')
        .select('employees!inner(id, full_name, bio, avatar_url)')
        .eq('service_id', serviceId)
        .eq('employees.tenant_id', tenantId)
        .eq('employees.is_active', true);
      if (error) throw error;
      return data?.map((d: any) => d.employees) ?? [];
    }
    const { data, error } = await supabase
      .from('employees')
      .select('id, full_name, bio, avatar_url')
      .eq('tenant_id', tenantId)
      .eq('is_active', true)
      .order('full_name');
    if (error) throw error;
    return data;
  },
  getAvailableSlots: async (employeeId: string, serviceId: string, date: string) => {
    const dateObj = new Date(date);
    const dayOfWeek = dateObj.getDay();

    const [hoursRes, serviceRes, bookingsRes, blockedRes] = await Promise.all([
      supabase.from('working_hours').select('*').eq('employee_id', employeeId).eq('day_of_week', dayOfWeek).single(),
      supabase.from('services').select('duration_minutes').eq('id', serviceId).single(),
      supabase.from('bookings').select('start_time, end_time').eq('employee_id', employeeId).eq('booking_date', date).neq('status', 'cancelled'),
      supabase.from('blocked_slots').select('start_time, end_time').eq('employee_id', employeeId).eq('blocked_date', date),
    ]);

    if (!hoursRes.data?.is_working) return { slots: [] };
    const duration = serviceRes.data?.duration_minutes || 60;
    const { start_time, end_time } = hoursRes.data;
    const [sh, sm] = start_time.split(':').map(Number);
    const [eh, em] = end_time.split(':').map(Number);
    let cur = sh * 60 + sm;
    const end = eh * 60 + em;
    const busy = [...(bookingsRes.data || []), ...(blockedRes.data || [])];
    const slots = [];
    while (cur + duration <= end) {
      const s = `${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`;
      const e = `${String(Math.floor((cur + duration) / 60)).padStart(2, '0')}:${String((cur + duration) % 60).padStart(2, '0')}`;
      const isBusy = busy.some(b => s < b.end_time.slice(0, 5) && e > b.start_time.slice(0, 5));
      if (!isBusy) slots.push({ start: s, end: e });
      cur += 30;
    }
    return { slots };
  },
  createBooking: async (tenantId: string, payload: any) => {
    const { data: svc } = await supabase.from('services').select('duration_minutes, price').eq('id', payload.service_id).single();
    const duration = svc?.duration_minutes || 60;
    const [h, m] = payload.start_time.split(':').map(Number);
    const endTotal = h * 60 + m + duration;
    const end_time = `${String(Math.floor(endTotal / 60)).padStart(2, '0')}:${String(endTotal % 60).padStart(2, '0')}`;
    const { data, error } = await supabase
      .from('bookings')
      .insert({ ...payload, tenant_id: tenantId, end_time, total_price: svc?.price })
      .select()
      .single();
    if (error) throw error;
    return data;
  },
};

// ── SUPER ADMIN ─────────────────────────────
export const superAdminApi = {
  getTenants: async () => {
    const { data, error } = await supabase.rpc('get_all_tenants');
    if (error) throw error;
    return data;
  },
  updateTenantStatus: async (id: string, status: string) => {
    if (status === 'active') await supabase.rpc('approve_tenant', { tenant_id: id });
    else if (status === 'suspended') await supabase.rpc('reject_tenant', { tenant_id: id });
  },
  deleteTenant: async (id: string) => {
    await supabase.rpc('delete_tenant', { tenant_id: id });
  },
  getStats: async () => {
    const [tenants, bookings] = await Promise.all([
      supabase.from('tenants').select('id', { count: 'exact', head: true }),
      supabase.from('bookings').select('id, total_price, payment_status'),
    ]);
    const revenue = bookings.data?.filter(b => b.payment_status === 'paid').reduce((s, b) => s + (parseFloat(b.total_price) || 0), 0) ?? 0;
    return {
      total_tenants: tenants.count ?? 0,
      total_bookings: bookings.data?.length ?? 0,
      total_revenue: revenue,
    };
  },
};
