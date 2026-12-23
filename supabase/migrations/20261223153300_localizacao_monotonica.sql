-- Localizacao monotona: uma sessao/aparelho com leitura antiga nao pode
-- sobrescrever a localizacao mais nova gravada por outra sessao.
alter table public.users
  add column if not exists location_captured_at timestamptz;

create or replace function public.atualizar_localizacao_usuario(
  p_lat double precision default null,
  p_lon double precision default null,
  p_city text default null,
  p_neighborhood text default null,
  p_state text default null,
  p_atualizar_endereco boolean default false,
  p_captured_at timestamptz default now()
) returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_atual timestamptz;
begin
  if v_user_id is null then
    raise exception 'nao autenticado';
  end if;
  if p_captured_at is null or p_captured_at < now() - interval '10 minutes'
     or p_captured_at > now() + interval '1 minute' then
    return false;
  end if;

  select location_captured_at into v_atual
    from public.users where user_id = v_user_id for update;
  if v_atual is not null and p_captured_at <= v_atual then
    return false;
  end if;

  update public.users set
    lat = coalesce(p_lat, lat),
    lon = coalesce(p_lon, lon),
    last_lat = coalesce(p_lat, last_lat),
    last_lng = coalesce(p_lon, last_lng),
    city = case when p_atualizar_endereco then p_city else city end,
    neighborhood = case when p_atualizar_endereco then p_neighborhood else neighborhood end,
    state = case when p_atualizar_endereco then p_state else state end,
    location_captured_at = p_captured_at,
    last_location_at = now(),
    updated_at = now()
  where user_id = v_user_id;
  return found;
end;
$$;

revoke all on function public.atualizar_localizacao_usuario(
  double precision, double precision, text, text, text, boolean, timestamptz
) from public, anon;
grant execute on function public.atualizar_localizacao_usuario(
  double precision, double precision, text, text, text, boolean, timestamptz
) to authenticated;
