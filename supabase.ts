import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://ijwfvxtpwexuobkojtdc.supabase.co';
const supabaseAnonKey = 'sb_publishable_soNE1SRf0CM19EJvl_yI9g_i6KyC7T9';

export const supabase = createClient(supabaseUrl, supabaseAnonKey);
