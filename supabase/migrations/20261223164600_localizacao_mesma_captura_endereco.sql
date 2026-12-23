-- Completa o endereco da MESMA captura de forma idempotente.
-- A sequencia antiga gravava coordenadas com p_captured_at e depois tentava
-- gravar cidade/bairro com o mesmo p_captured_at; a regra monotona
-- (p_captured_at <= location_captured_at) rejeitava a segunda chamada com
-- retorno false e a cidade antiga permanecia. Agora:
--   captura anterior a gravada -> false (stale nunca sobrescreve);
--   mesma captura + mesmas coordenadas (ou sem coordenadas) + endereco ->
--     completa cidade/bairro/UF sem mover coordenadas;
--   mesma captura com coordenadas diferentes -> false.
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
  v_lat double precision;
  v_lon double precision;
begin
  if v_user_id is null then
    raise exception 'nao autenticado';
  end if;
  if p_captured_at is null or p_captured_at < now() - interval '10 minutes'
     or p_captured_at > now() + interval '1 minute' then
    return false;
  end if;

  select location_captured_at, lat, lon into v_atual, v_lat, v_lon
    from public.users where user_id = v_user_id for update;

  if v_atual is not null and p_captured_at < v_atual then
    return false;
  end if;

  if v_atual is not null and p_captured_at = v_atual then
    -- Mesma captura: so completa endereco, nunca move coordenadas.
    if p_lat is not null and v_lat is not null and abs(p_lat - v_lat) > 0.0000001 then
      return false;
    end if;
    if p_lon is not null and v_lon is not null and abs(p_lon - v_lon) > 0.0000001 then
      return false;
    end if;
    if not p_atualizar_endereco then
      return true;
    end if;
    update public.users set
      city = p_city,
      neighborhood = p_neighborhood,
      state = p_state,
      last_location_at = now(),
      updated_at = now()
    where user_id = v_user_id;
    return found;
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
