import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

export const BASE_URL = 'https://web.springedge.com/api';

const HINTS: Record<string, string> = {
	'invalid api key': 'Check the API key in the Spring Edge credential',
	'invalid credentials or inactive account':
		'Check the API key. Spring Edge also returns this when the account balance is zero',
	'invalid sender id': 'Use a sender header that is approved on your Spring Edge account',
	'invalid template match':
		'The message text must match an approved DLT template for this sender exactly, with only the {#var#} slots changed. Use Template > List Templates to see the approved text',
	'invalid mobile numbers':
		'Use 10-digit Indian numbers or numbers with the 91 country code, separated by commas',
	'insufficent funds': 'Recharge your Spring Edge account',
	'insufficient funds': 'Recharge your Spring Edge account',
	'invalid input data': 'A required field is missing or malformed',
	'invalid label': 'Use a short alphanumeric label',
	'invalid callback url': 'Use a full public https:// URL for the callback',
	'promo time exceeded': 'Promotional SMS can only be sent between 9 AM and 9 PM IST',
};

export function hintFor(message: string): string | undefined {
	const key = message.trim().toLowerCase();
	for (const [k, v] of Object.entries(HINTS)) {
		if (key.includes(k)) return v;
	}
	return undefined;
}

/** Returns the error text if a 200 response body carries an error, otherwise undefined. */
export function extractError(body: unknown): string | undefined {
	if (body === null || body === undefined || body === '') return 'Empty response from Spring Edge';
	if (typeof body === 'string') return body.trim();
	if (typeof body === 'object' && !Array.isArray(body)) {
		const err = (body as IDataObject).error;
		if (err !== undefined && err !== null && err !== '') {
			return typeof err === 'string' ? err : JSON.stringify(err);
		}
	}
	return undefined;
}

function parseBody(raw: unknown): unknown {
	if (typeof raw !== 'string') return raw;
	const text = raw.trim();
	if (text.startsWith('{') || text.startsWith('[')) {
		try {
			return JSON.parse(text);
		} catch {
			return text;
		}
	}
	return text;
}

export async function springEdgeRequest(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	endpoint: string,
	body: IDataObject = {},
	itemIndex?: number,
): Promise<IDataObject | IDataObject[]> {
	const options: IHttpRequestOptions = {
		method: 'POST',
		baseURL: BASE_URL,
		url: `/${endpoint}`,
		headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
		body: { ...body, format: 'json' },
		json: false,
	};

	let raw: unknown;
	try {
		raw = await this.helpers.httpRequestWithAuthentication.call(this, 'springEdgeApi', options);
	} catch (error) {
		const e = error as JsonObject & { httpCode?: string; response?: JsonObject };
		const status = Number(
			(e.httpCode as string) ?? (e.response as JsonObject | undefined)?.status ?? 0,
		);
		const responseBody = parseBody((e.response as JsonObject | undefined)?.data);
		const apiMessage = extractError(responseBody) ?? (e.message as string) ?? 'Request failed';
		let description = hintFor(apiMessage);
		if (status === 429) {
			const headers = ((e.response as JsonObject | undefined)?.headers ?? {}) as IDataObject;
			const retry = headers['retry-after'];
			description = `Rate limited by Spring Edge${retry ? `; retry after ${retry as string} s` : ''}`;
		}
		throw new NodeApiError(this.getNode(), e, {
			message: `Spring Edge: ${apiMessage}`,
			description,
			httpCode: status ? String(status) : undefined,
			itemIndex,
		});
	}

	const parsed = parseBody(raw);
	const apiError = extractError(parsed);
	if (apiError !== undefined) {
		throw new NodeApiError(this.getNode(), { error: apiError } as JsonObject, {
			message: `Spring Edge: ${apiError}`,
			description: hintFor(apiError),
			httpCode: '200',
			itemIndex,
		});
	}
	return parsed as IDataObject | IDataObject[];
}

/** Fill each {#var#} slot in order. Throws if the counts differ. */
export function fillTemplate(template: string, values: string[]): string {
	const slots = template.split('{#var#}').length - 1;
	if (slots !== values.length) {
		throw new Error(
			`Template has ${slots} {#var#} slot(s) but ${values.length} value(s) were given`,
		);
	}
	let i = 0;
	return template.replace(/\{#var#\}/g, () => values[i++]);
}
