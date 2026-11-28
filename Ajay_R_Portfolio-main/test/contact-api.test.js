const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');

const routeModule = require(path.join(__dirname, '..', 'api', 'contact.js'));

function buildRes() {
  return {
    statusCode: 200,
    body: null,
    headers: {},
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      this.headers['Content-Type'] = 'application/json';
      return this;
    },
    send(payload) {
      this.body = payload;
      return this;
    },
    setHeader(name, value) {
      this.headers[name] = value;
      return this;
    }
  };
}

test('returns 400 when required form fields are missing', async () => {
  const req = { method: 'POST', body: { name: 'Ajay', email: 'invalid-email' } };
  const res = buildRes();

  await routeModule(req, res);

  assert.equal(res.statusCode, 400);
  assert.match(String(res.body.message || ''), /valid email/i);
});

test('rejects malformed email addresses without sending a message', async () => {
  const originalSend = global.__RESEND_SEND__;
  let sendCount = 0;
  global.__RESEND_SEND__ = async () => {
    sendCount += 1;
    return { id: 'email_123' };
  };

  try {
    for (const [index, email] of [
      'visitor..name@example.com',
      'visitor@-example.com',
      'visitor@example..com'
    ].entries()) {
      const req = {
        method: 'POST',
        body: { name: 'Visitor', email, message: 'Test message' },
        headers: { 'x-forwarded-for': `203.0.113.${index + 10}` }
      };
      const res = buildRes();

      await routeModule(req, res);

      assert.equal(res.statusCode, 400);
      assert.match(String(res.body.message || ''), /valid email/i);
    }

    assert.equal(sendCount, 0);
  } finally {
    global.__RESEND_SEND__ = originalSend;
  }
});

test('sends a valid message through the email service', async () => {
  const originalEnvironment = {
    apiKey: process.env.RESEND_API_KEY,
    toEmail: process.env.CONTACT_TO_EMAIL,
    fromEmail: process.env.RESEND_FROM_EMAIL
  };
  const originalSend = global.__RESEND_SEND__;
  process.env.RESEND_API_KEY = 'test-key';
  delete process.env.CONTACT_TO_EMAIL;
  process.env.RESEND_FROM_EMAIL = 'portfolio@resend.dev';

  const sendCalls = [];
  global.__RESEND_SEND__ = async (payload) => {
    sendCalls.push(payload);
    return { id: 'email_123' };
  };

  const req = {
    method: 'POST',
    body: {
      name: 'Visitor Name',
      email: 'visitor@example.com',
      message: '<script>alert(1)</script>'
    },
    headers: { 'x-forwarded-for': '203.0.113.5' }
  };
  const res = buildRes();

  try {
    await routeModule(req, res);

    assert.equal(res.statusCode, 200);
    assert.equal(sendCalls.length, 1);
    assert.equal(sendCalls[0].to, 'ajay2315q@gmail.com');
    assert.equal(sendCalls[0].reply_to, 'visitor@example.com');
    assert.match(sendCalls[0].subject, /Visitor Name/i);
    assert.match(sendCalls[0].html, /Visitor Name/i);
    assert.match(sendCalls[0].html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/i);
  } finally {
    global.__RESEND_SEND__ = originalSend;
    if (originalEnvironment.apiKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = originalEnvironment.apiKey;
    if (originalEnvironment.toEmail === undefined) delete process.env.CONTACT_TO_EMAIL;
    else process.env.CONTACT_TO_EMAIL = originalEnvironment.toEmail;
    if (originalEnvironment.fromEmail === undefined) delete process.env.RESEND_FROM_EMAIL;
    else process.env.RESEND_FROM_EMAIL = originalEnvironment.fromEmail;
  }
});
