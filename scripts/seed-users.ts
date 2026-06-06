import { createClient } from '@insforge/sdk';

const INSforge = createClient({
  baseUrl: 'https://n89dh6y6.us-east.insforge.app',
});

async function main() {
  const users = [
    { email: 'admin@restaurante.com', password: 'admin123', name: 'Admin Gerente', role: 'gerente' },
    { email: 'cajero@restaurante.com', password: 'cajero123', name: 'Cajero Principal', role: 'cajero' },
    { email: 'cocinero@restaurante.com', password: 'cocinero123', name: 'Cocinero Jefe', role: 'cocinero' },
  ];

  for (const u of users) {
    const { data, error } = await INSforge.auth.signUp({
      email: u.email,
      password: u.password,
      name: u.name,
    });

    if (error) {
      console.log(`User ${u.email}: ${error.error || error.message}`);
    } else {
      console.log(`✓ User ${u.email} created: ${data?.user?.id}`);
      if (data?.accessToken) {
        const client = createClient({
          baseUrl: 'https://n89dh6y6.us-east.insforge.app',
          edgeFunctionToken: data.accessToken,
        });
        const { data: profile } = await client.auth.setProfile({ role: u.role });
        console.log(`  ✓ Profile set with role: ${u.role}`);
      }
    }
  }
}

main().catch(console.error);
