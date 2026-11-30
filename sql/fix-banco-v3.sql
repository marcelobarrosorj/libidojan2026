-- =====================================================================
-- LIBIDO - CORRECAO DE BANCO v3 (Haversine corrigido + last_seen + REVOKE)
-- Cole e execute no SQL Editor do Supabase
-- =====================================================================

-- 0) Garante a coluna last_seen em public.users
alter table public.users add column if not exists last_seen timestamptz;

-- 1) Presenca: atualiza is_online, last_seen e updated_at
create or replace function public.marcar_presenca(p_online boolean)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_uid text := auth.uid()::text;
begin
  if v_uid is null or v_uid = '' then
    return;
  end if;
  update public.users
     set is_online  = coalesce(p_online, false),
         last_seen  = now(),
         updated_at = now()
   where user_id = v_uid;
end;
$$;

revoke all on function public.marcar_presenca(boolean) from public, anon;
grant execute on function public.marcar_presenca(boolean) to authenticated;

-- 2) Remove qualquer assinatura anterior de radar_mapa (evita overload)
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure::text as assinatura
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'radar_mapa'
  loop
    execute 'drop function if exists ' || r.assinatura || ' cascade';
  end loop;
end $$;

-- 3) radar_mapa corrigida (Haversine com *, guarda contra p_celula = 0, retorna last_seen)
create or replace function public.radar_mapa(
  p_raio_km double precision default 50,
  p_celula  double precision default 0.0001
)
returns table (
  peer_id   text,
  nickname  text,
  photo_url text,
  online    boolean,
  last_seen timestamptz,
  faixa     text,
  ordem     integer,
  anel_m    integer,
  angulo    double precision,
  lat_pin   double precision,
  lon_pin   double precision
)
language sql
security definer
set search_path to 'public'
as $$
  with cfg as (
    select greatest(coalesce(p_celula, 0.0001), 1e-9) as celula,
           greatest(coalesce(p_raio_km, 50), 0) as raio_km
  )
  select b.user_id,
         b.nickname,
         b.foto,
         b.online,
         b.last_seen,
         f.faixa,
         f.ordem,
         f.anel_m,
         b.angulo,
         b.lat_pin,
         b.lon_pin
  from (
    select u.user_id,
           u.nickname,
           coalesce(u.photo_url, u.photos->>0) as foto,
           (
             coalesce(u.is_online, false) = true
             and coalesce(u.last_seen, u.updated_at) >= now() - interval '10 minutes'
           ) as online,
           coalesce(u.last_seen, u.updated_at) as last_seen,
           6371 * acos(least(1, greatest(-1,
               sin(radians(eu.lat)) * sin(radians(u.lat))
             + cos(radians(eu.lat)) * cos(radians(u.lat)) * cos(radians(u.lon - eu.lon))
           ))) as km,
           ((((('x' || substr(md5(u.user_id || 'ang'), 1, 8))::bit(32)::int) & 65535)::numeric
             / 65535.0) * 360)::double precision as angulo,
           (round(u.lat / cfg.celula) * cfg.celula
             + ((((('x' || substr(md5(u.user_id || 'x'), 1, 8))::bit(32)::int) & 255)::numeric
                 / 255.0) - 0.5) * cfg.celula)::double precision as lat_pin,
           (round(u.lon / cfg.celula) * cfg.celula
             + ((((('x' || substr(md5(u.user_id || 'y'), 1, 8))::bit(32)::int) & 255)::numeric
                 / 255.0) - 0.5) * cfg.celula)::double precision as lon_pin
    from public.users u
    cross join cfg
    cross join (
      select lat, lon from public.users where user_id = auth.uid()::text
    ) eu
    where u.user_id <> auth.uid()::text
      and eu.lat is not null and eu.lon is not null
      and u.lat  is not null and u.lon  is not null
      and not coalesce(u.is_deleted, false)
      and not coalesce(u.is_banned,  false)
  ) b
  cross join cfg
  cross join lateral public.faixa_distancia(b.km) f
  where b.km <= cfg.raio_km
    and b.foto is not null
  order by b.online desc, f.ordem asc, b.nickname asc
  limit 200;
$$;

revoke all on function public.radar_mapa(double precision, double precision) from public, anon;
grant execute on function public.radar_mapa(double precision, double precision) to authenticated;

-- 4) Contagem real de seguidores para o Ranking (contorna RLS de follows)
create or replace function public.contar_seguidores_ranking()
returns table (user_id text, total bigint)
language sql
security definer
set search_path to 'public'
as $$
  select f.following_id::text as user_id, count(*)::bigint as total
  from public.follows f
  group by f.following_id;
$$;

revoke all on function public.contar_seguidores_ranking() from public, anon;
grant execute on function public.contar_seguidores_ranking() to authenticated;

-- 5) Conferencia final
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('radar_mapa','marcar_presenca','contar_seguidores_ranking','faixa_distancia')
order by p.proname;