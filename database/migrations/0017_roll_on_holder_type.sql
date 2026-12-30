-- A fifth kind of product: the roll-on bottle holder. It has to run on its own, before 0018,
-- because Postgres won't use a new enum value inside the transaction that adds it (see 0007).
-- New databases get the value from 0001, and this is then a no-op.
alter type public.generator_key add value if not exists 'roll-on-holder';
