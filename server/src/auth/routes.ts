import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Ctx } from '../context.js';
import { ApiError } from '../errors.js';
import { DUMMY_HASH, hashPassword, verifyPassword } from './password.js';
import { SESSION_COOKIE, SESSION_DAYS, createSession, deleteSession } from './sessions.js';
import { validateLogin, validateRegister } from './validate.js';
import { findByUsername, insertUser } from '../users/repo.js';
import { buildMe } from '../users/routes.js';

function setSessionCookie(req: FastifyRequest, reply: FastifyReply, token: string) {
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: req.protocol === 'https',
    maxAge: SESSION_DAYS * 24 * 3600,
  });
}

export function authRoutes(app: FastifyInstance, ctx: Ctx) {
  app.post('/api/auth/register', async (req, reply) => {
    const v = validateRegister(req.body);
    if (!v.ok) throw new ApiError('VALIDATION_FAILED', '注册信息不符合要求', { fields: v.fields });
    const hash = await hashPassword(v.value.password);
    const user = await insertUser(ctx.db, v.value.username, hash);
    if (!user) throw new ApiError('USERNAME_TAKEN', '该用户名已被注册', { fields: { username: '该用户名已被注册' } });
    const token = await createSession(ctx.db, user.id);
    setSessionCookie(req, reply, token);
    ctx.log.info({ event: 'user_registered', userId: user.id }, 'user registered');
    return reply.status(201).send(await buildMe(ctx, user.id));
  });

  app.post('/api/auth/login', async (req, reply) => {
    const v = validateLogin(req.body);
    if (!v) throw new ApiError('INVALID_CREDENTIALS');
    const user = await findByUsername(ctx.db, v.username);
    const ok = await verifyPassword(v.password, user?.password_hash ?? DUMMY_HASH);
    if (!user || !ok) throw new ApiError('INVALID_CREDENTIALS');
    const token = await createSession(ctx.db, user.id);
    setSessionCookie(req, reply, token);
    return reply.status(200).send(await buildMe(ctx, user.id));
  });

  app.post('/api/auth/logout', async (req, reply) => {
    await deleteSession(ctx.db, req.cookies?.[SESSION_COOKIE]);
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
    return reply.status(204).send();
  });
}
