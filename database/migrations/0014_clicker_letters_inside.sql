-- The letters are now printed into the keys instead of sitting on top of them, so the
-- product description says so. It changes only the original sentence: a description you
-- have rewritten in Admin stays as it is.

update public.products
set description = replace(description,
  'Letters are separate pieces on top of the caps, so the color goes all the way through.',
  'Each letter is printed into the face of its key in its own color, so it sits flush and can''t peel off.')
where slug = 'customized-name-clicker';
