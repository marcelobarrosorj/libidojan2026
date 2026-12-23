-- Clientes antigos chamavam atualizar_localizacao_usuario com 6 argumentos
-- nomeados. Com dois overloads (6 e 7 args, todos com default), a chamada
-- era ambigua e a localizacao nao gravava. Mantem somente a funcao
-- monotona de 7 argumentos; chamadas de 6 resolvem nela via default now().
drop function if exists public.atualizar_localizacao_usuario(
  double precision, double precision, text, text, text, boolean
);

revoke all on function public.atualizar_localizacao_usuario(
  double precision, double precision, text, text, text, boolean, timestamptz
) from public, anon;
grant execute on function public.atualizar_localizacao_usuario(
  double precision, double precision, text, text, text, boolean, timestamptz
) to authenticated;
