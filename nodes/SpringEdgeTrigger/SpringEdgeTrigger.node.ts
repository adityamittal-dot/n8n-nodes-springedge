import {
	NodeConnectionTypes,
	type IDataObject,
	type IHookFunctions,
	type INodeType,
	type INodeTypeDescription,
	type IWebhookFunctions,
	type IWebhookResponseData,
} from 'n8n-workflow';

export class SpringEdgeTrigger implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Spring Edge Delivery Trigger',
		name: 'springEdgeTrigger',
		icon: {
			light: 'file:../../icons/springedge.svg',
			dark: 'file:../../icons/springedge.dark.svg',
		},
		group: ['trigger'],
		subtitle: 'Delivery report',
		version: 1,
		description: 'Starts the workflow when Spring Edge sends an SMS delivery report',
		defaults: { name: 'Spring Edge Delivery Trigger' },
		inputs: [],
		outputs: [NodeConnectionTypes.Main],
		webhooks: [
			{
				name: 'default',
				httpMethod: 'GET',
				responseMode: 'onReceived',
				path: 'springedge-dlr',
			},
		],
		properties: [
			{
				displayName:
					"Copy this node's Production URL (shown above under Webhook URLs) and pass it as the Callback URL option of Spring Edge > SMS > Send. Spring Edge calls it with status, label, recipient and messageid.",
				name: 'notice',
				type: 'notice',
				default: '',
			},
			{
				displayName: 'Include Raw Query',
				name: 'includeRaw',
				type: 'boolean',
				default: false,
				required: true,
				description: 'Whether to also output every query parameter Spring Edge sent',
			},
		],
	};

	// Spring Edge has no API to register a webhook: the callback URL is sent with
	// each SMS (callbackurl option). The lifecycle methods are therefore no-ops.
	webhookMethods = {
		default: {
			async checkExists(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async create(this: IHookFunctions): Promise<boolean> {
				return true;
			},
			async delete(this: IHookFunctions): Promise<boolean> {
				return true;
			},
		},
	};

	async webhook(this: IWebhookFunctions): Promise<IWebhookResponseData> {
		const query = this.getQueryData() as IDataObject;
		const includeRaw = this.getNodeParameter('includeRaw', false) as boolean;
		const json: IDataObject = {
			status: query.status ?? null,
			label: query.label ?? null,
			recipient: query.recipient ?? null,
			messageid: query.messageid ?? null,
		};
		if (includeRaw) json.raw = query;
		return { workflowData: [[{ json }]] };
	}
}
