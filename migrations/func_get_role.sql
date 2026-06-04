CREATE OR REPLACE FUNCTION get_user_role()
RETURNS user_role
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT COALESCE((raw_user_meta_data->>'role')::user_role, 'cajero'::user_role)
  FROM auth.users
  WHERE id = auth.uid();
$$;
