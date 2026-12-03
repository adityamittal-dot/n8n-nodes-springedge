'use strict';
// Unit tests with a mocked n8n context; no network calls. Run `npm run build` first.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { SpringEdge } = require('../dist/nodes/SpringEdge/SpringEdge.node.js');
const { SpringEdgeTrigger } = require('../dist/nodes/SpringEdgeTrigger/SpringEdgeTrigger.node.js');
const { fillTemplate, extractError, hintFor } = require('../dist/nodes/SpringEdge/GenericFunctions.js');

function ctx(params, responder, { continueOnFail = false, items = [{ json: {} }] } = {}) {
	const calls = [];
	const self = {
		calls,
		getInputData: () => items,
		getNode: () => ({ name: 'Spring Edge', type: 'n8n-nodes-springedge.springEdge', typeVersion: 1, parameters: {} }),
		getNodeParameter: (name, _i, fallback) => (name in params ? params[name] : fallback),
		continueOnFail: () => continueOnFail,
		helpers: {
			httpRequestWithAuthentication: async function (cred, opts) {
				calls.push({ cred, opts });
				return responder(opts);
			},
		},
	};
	return self;
}

const send = { resource: 'sms', operation: 'send', sender: 'SEDEMO', to: ' 919876543210, 919876543211 ,', message: 'Hello A, This is a B message from spring edge.', options: { unicode: true, label: 'ord1', callbackurl: 'https://x.test/cb' } };

test('send posts the right form fields and returns the API result', async () => {
	const c = ctx(send, () => JSON.stringify({ groupID: 'g1', MessageIDs: 'm1,m2', status: 'AWAITED-DLR' }));
	const out = await new SpringEdge().execute.call(c);
	assert.equal(c.calls.length, 1);
	const { cred, opts } = c.calls[0];
	assert.equal(cred, 'springEdgeApi');
	assert.equal(opts.method, 'POST');
	assert.equal(opts.baseURL + opts.url, 'https://web.springedge.com/api/web/send');
	assert.equal(opts.headers['Content-Type'], 'application/x-www-form-urlencoded');
	assert.deepEqual(opts.body, { sender: 'SEDEMO', to: '919876543210,919876543211', message: send.message, unicode: 1, label: 'ord1', callbackurl: 'https://x.test/cb', format: 'json' });
	assert.equal('promo' in opts.body, false);
	assert.equal('apikey' in opts.body, false, 'api key is added by the credential, not the node');
	assert.deepEqual(out[0][0].json, { groupID: 'g1', MessageIDs: 'm1,m2', status: 'AWAITED-DLR' });
});

test('200 with Invalid Template Match throws NodeApiError with DLT hint', async () => {
	const c = ctx(send, () => ({ error: 'Invalid Template Match' }));
	await assert.rejects(new SpringEdge().execute.call(c), (e) => {
		assert.equal(e.constructor.name, 'NodeApiError');
		assert.match(e.message, /Invalid Template Match/);
		assert.match(e.description, /match an approved DLT template/);
		return true;
	});
});

test('200 with a plain string error body throws', async () => {
	const c = ctx(send, () => 'Invalid Mobile Numbers');
	await assert.rejects(new SpringEdge().execute.call(c), /Invalid Mobile Numbers/);
});

test('continueOnFail returns the error as an item', async () => {
	const c = ctx(send, () => ({ error: 'Insufficent Funds' }), { continueOnFail: true });
	const out = await new SpringEdge().execute.call(c);
	assert.match(out[0][0].json.error, /Insufficent Funds/);
});

test('HTTP 403 promo time error is mapped with a hint', async () => {
	const c = ctx({ ...send, options: { promo: true } }, () => {
		const err = new Error('Request failed with status code 403');
		err.httpCode = '403';
		err.response = { status: 403, data: '{"error":"Promo Time Exceeded"}', headers: {} };
		throw err;
	});
	await assert.rejects(new SpringEdge().execute.call(c), (e) => {
		assert.equal(e.constructor.name, 'NodeApiError');
		assert.match(e.message, /Promo Time Exceeded/);
		assert.match(e.description, /9 AM and 9 PM/);
		return true;
	});
});

test('HTTP 429 mentions Retry-After', async () => {
	const c = ctx(send, () => {
		const err = new Error('Too many');
		err.response = { status: 429, data: '', headers: { 'retry-after': '30' } };
		throw err;
	});
	await assert.rejects(new SpringEdge().execute.call(c), (e) => /retry after 30/.test(e.description));
});

test('empty To fails validation before any request', async () => {
	const c = ctx({ ...send, to: ' , ' }, () => ({}));
	await assert.rejects(new SpringEdge().execute.call(c), (e) => e.constructor.name === 'NodeOperationError');
	assert.equal(c.calls.length, 0);
});

test('balance, status, group status and headers hit the right endpoints', async () => {
	const cases = [
		[{ resource: 'account', operation: 'getBalance' }, 'status/credit', {}, { credits: 92 }],
		[{ resource: 'sms', operation: 'getStatus', lookupBy: 'messageid', messageId: 'm1' }, 'status/message', { messageid: 'm1' }, { id: 'm1', status: 'DELIVRD' }],
		[{ resource: 'sms', operation: 'getStatus', lookupBy: 'mobile', mobile: '919876543210' }, 'status/message', { mobile: '919876543210' }, { id: 'm1' }],
		[{ resource: 'sms', operation: 'getGroupStatus', groupId: 'g1' }, 'status/group', { messagegid: 'g1' }, [{ id: 'm1' }, { id: 'm2' }]],
	];
	for (const [params, ep, extra, resp] of cases) {
		const c = ctx(params, () => resp);
		const out = await new SpringEdge().execute.call(c);
		assert.equal(c.calls[0].opts.url, '/' + ep);
		assert.deepEqual(c.calls[0].opts.body, { ...extra, format: 'json' });
		assert.equal(out[0].length, Array.isArray(resp) ? resp.length : 1);
	}
});

test('list headers and templates split into items', async () => {
	let c = ctx({ resource: 'sender', operation: 'listHeaders' }, () => ({ headers: [{ header_name: 'SEDEMO', type: 'Transactional', templates: 5 }, { header_name: '624262', type: 'Promotional', templates: 1 }] }));
	let out = await new SpringEdge().execute.call(c);
	assert.equal(out[0].length, 2);
	c = ctx({ resource: 'template', operation: 'listTemplates', sender: 'SEDEMO' }, () => ({ header_name: 'SEDEMO', templates: [{ template_text: 'Hello {#var#}, a {#var#} msg' }] }));
	out = await new SpringEdge().execute.call(c);
	assert.deepEqual(out[0][0].json, { header_name: 'SEDEMO', template_text: 'Hello {#var#}, a {#var#} msg', variables: 2 });
	assert.deepEqual(c.calls[0].opts.body, { sender: 'SEDEMO', format: 'json' });
});

test('getHeaders load options', async () => {
	const c = ctx({}, () => ({ headers: [{ header_name: 'SEDEMO', type: 'Transactional', templates: 5 }] }));
	const opts = await new SpringEdge().methods.loadOptions.getHeaders.call(c);
	assert.deepEqual(opts, [{ name: 'SEDEMO (Transactional)', value: 'SEDEMO' }]);
});

test('fill template operation and helper', async () => {
	assert.equal(fillTemplate('Hi {#var#}, order {#var#}', ['Asha', '42']), 'Hi Asha, order 42');
	assert.throws(() => fillTemplate('Hi {#var#}', []), /1 \{#var#\} slot/);
	const c = ctx({ resource: 'template', operation: 'fill', templateText: 'Code {#var#} now', values: { value: [{ value: '1234' }] } }, () => { throw new Error('no http'); });
	const out = await new SpringEdge().execute.call(c);
	assert.deepEqual(out[0][0].json, { message: 'Code 1234 now' });
	assert.equal(c.calls.length, 0);
});

test('extractError and hintFor', () => {
	assert.equal(extractError({ credits: 0 }), undefined);
	assert.equal(extractError({ error: 'Invalid Sender ID' }), 'Invalid Sender ID');
	assert.equal(extractError(''), 'Empty response from Spring Edge');
	assert.match(hintFor('Invalid Credentials or Inactive Account'), /balance is zero/);
	assert.equal(hintFor('something new'), undefined);
});

test('delivery trigger emits callback fields', async () => {
	const t = new SpringEdgeTrigger();
	assert.equal(t.description.webhooks[0].httpMethod, 'GET');
	const res = await t.webhook.call({
		getQueryData: () => ({ status: 'DELIVRD', label: 'ord1', recipient: '919876543210', messageid: 'm1', extra: 'x' }),
		getNodeParameter: () => false,
	});
	assert.deepEqual(res.workflowData[0][0].json, { status: 'DELIVRD', label: 'ord1', recipient: '919876543210', messageid: 'm1' });
	assert.equal(await t.webhookMethods.default.checkExists.call({}), true);
});
