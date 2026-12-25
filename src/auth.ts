import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { PrismaAdapter } from "@auth/prisma-adapter";
import { prisma } from "@/lib/db";
import { isSuperAdminEmail } from "@/lib/super-admin";

/** Email-only login for local testing of several roles. Never on in production. */
export const devLoginEnabled =
  process.env.NODE_ENV !== "production" && process.env.AUTH_DEV_LOGIN === "true";

export const { handlers, auth, signIn, signOut } = NextAuth({
  adapter: PrismaAdapter(prisma),
  // JWT holds only the user id; role, status and permissions are read from Postgres per request.
  session: { strategy: "jwt" },
  trustHost: true,
  pages: { signIn: "/" },
  providers: [
    // Without this Google silently reuses the account that is already signed in, so nobody could switch.
    Google({ authorization: { params: { prompt: "select_account" } } }),
    ...(devLoginEnabled
      ? [
          Credentials({
            id: "dev",
            name: "Dev login",
            credentials: { email: { label: "Email" }, name: { label: "Name" } },
            async authorize(creds) {
              const email = String(creds?.email ?? "").trim().toLowerCase();
              if (!/^[^@\s]+@[^@\s]+$/.test(email)) return null;
              const name = String(creds?.name ?? "").trim() || email.split("@")[0];
              const user = await prisma.user.upsert({
                where: { email },
                update: {},
                create: { email, name },
              });
              return { id: user.id, email: user.email, name: user.name };
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.uid = user.id;
      return token;
    },
    async session({ session, token }) {
      if (token.uid && session.user) (session.user as { id?: string }).id = token.uid as string;
      return session;
    },
  },
  events: {
    async signIn({ user }) {
      if (user.id && isSuperAdminEmail(user.email)) {
        await prisma.user.update({ where: { id: user.id }, data: { isSuperAdmin: true } });
      }
    },
  },
});
