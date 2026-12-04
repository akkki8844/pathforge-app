-- Rotate the pre-seeded account passwords whose plaintext appears in earlier migrations.
-- Owners regain access through "Forgot password".
UPDATE auth.users
   SET encrypted_password = crypt(encode(gen_random_bytes(32), 'hex'), gen_salt('bf')),
       updated_at = now()
 WHERE lower(email) IN ('pathforgeadmin@gmail.com', 'pathforgevc@gmail.com');