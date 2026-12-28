-- The letters now stand 0.4 mm above their keys. The description says so, whichever of the
-- two earlier sentences it still has; one you have rewritten in Admin stays as it is.

update public.products
set description = replace(replace(description,
  'Letters are separate pieces on top of the caps, so the color goes all the way through.',
  'Each letter is printed into its key in its own color and stands slightly raised, so you can feel it and it can''t peel off.'),
  'Each letter is printed into the face of its key in its own color, so it sits flush and can''t peel off.',
  'Each letter is printed into its key in its own color and stands slightly raised, so you can feel it and it can''t peel off.')
where slug = 'customized-name-clicker';
