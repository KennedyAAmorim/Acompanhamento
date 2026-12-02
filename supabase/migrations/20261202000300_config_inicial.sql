-- Configuração inicial: unidades de negócio usadas na mesa (editáveis no app).
-- Não contém nenhum número de venda ou meta.
insert into public.categorias (nome, cor, ordem) values
  ('Nestlé',       '#1F6B4E', 1),
  ('Ninho',        '#3E8FB8', 2),
  ('Garoto',       '#C99A3B', 3),
  ('Purina',       '#7D5BA6', 4),
  ('Food Service', '#D2643A', 5)
on conflict do nothing;

insert into public.equipes (nome) values ('Mesa Key Account') on conflict do nothing;
