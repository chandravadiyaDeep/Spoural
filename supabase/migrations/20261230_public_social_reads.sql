-- Apply after the original schema.sql has already succeeded.
-- Public visitors can read live reactions and visible comments before they post.
-- Writes remain restricted to authenticated users (anonymous Auth users are authenticated).

grant select on table public.reactions to anon;
grant select on table public.comments to anon;

-- Ensure the intended read policies explicitly include public visitors.
drop policy if exists "Read reactions" on public.reactions;
create policy "Read reactions" on public.reactions
  for select to anon, authenticated using (true);

drop policy if exists "Read visible comments" on public.comments;
create policy "Read visible comments" on public.comments
  for select to anon, authenticated using (is_hidden = false);
