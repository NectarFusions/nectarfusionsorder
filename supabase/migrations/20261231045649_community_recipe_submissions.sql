-- Customer cookbook submissions are private until an authorized editor selects them.
create table public.community_recipe_submissions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  contributor_name text not null check (char_length(contributor_name) between 1 and 120),
  contact_email text not null check (char_length(contact_email) between 3 and 320),
  credit_name text not null check (char_length(credit_name) between 1 and 120),
  recipe_title text not null check (char_length(recipe_title) between 1 and 180),
  honey_flavor text not null check (char_length(honey_flavor) between 1 and 160),
  category text not null check (char_length(category) between 1 and 80),
  servings text not null default '' check (char_length(servings) <= 80),
  prep_time text not null default '' check (char_length(prep_time) <= 80),
  cook_time text not null default '' check (char_length(cook_time) <= 80),
  ingredients text not null check (char_length(ingredients) between 1 and 8000),
  instructions text not null check (char_length(instructions) between 1 and 12000),
  story text not null default '' check (char_length(story) <= 5000),
  comments text not null default '' check (char_length(comments) <= 5000),
  image_paths text[] not null default '{}' check (cardinality(image_paths) <= 2),
  consent_at timestamptz not null,
  consent_version text not null,
  status text not null default 'pending' check (status in ('pending','selected','declined','archived')),
  admin_notes text not null default '' check (char_length(admin_notes) <= 5000),
  reviewed_by uuid,
  reviewed_at timestamptz
);
alter table public.community_recipe_submissions enable row level security;
revoke all on public.community_recipe_submissions from public, anon, authenticated;
grant select, insert, update, delete on public.community_recipe_submissions to service_role;
create index community_recipe_submissions_queue_idx on public.community_recipe_submissions(status, created_at desc, id);
insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('community-recipe-images','community-recipe-images',false,2097152,array['image/jpeg','image/png','image/webp']);
-- No direct client storage access, even if another permissive bucket policy exists.
create policy "Community recipe photos require server authorization"
on storage.objects as restrictive for all to anon, authenticated
using (bucket_id <> 'community-recipe-images')
with check (bucket_id <> 'community-recipe-images');
