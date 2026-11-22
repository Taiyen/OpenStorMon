import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { LLMMessage, LLMResponse, LLMHistory as ILLMHistory, LLM_DEFAULT_URL } from '@dto/llm.dto';
import { SettingsItem, llmProviderKey } from '@dto/settings.dto';
import { Settings } from '../configuration/Settings';
import { decryptLlmApiKey } from '../configuration/llmSettings';
import { XormonException } from '@xormon/exception/xormon.exception';
import { InputSchema, ToolDefinition } from './tools/ToolDefinition';
import { ConfigurationTool } from './tools/configuration.tool';
import { SearchTool } from './tools/search.tool';
import { RequestBuilder, RequestMethod } from '@xormon/request/request.builder';
import { PROTO } from '@common/hostcfgs/hostcfgData.types';
import { getDataSource } from '@xormon/config/dataSource';
import { ObjectItem } from '@entity/objectItem.entity';
import { TopTool } from './tools/top.tool';
import { PerformanceTool } from './tools/performance.tool';
import * as winston from 'winston';
import { logFormat } from '@xormon/service/log/Format';
import { AlertTool } from './tools/alerts.tool';
import { DocumentationTool } from './tools/documentation.tool';
import { PageTool } from './tools/page.tool';
import { Request } from 'express';
import { InjectRepository } from '@nestjs/typeorm';
import { LLMHistory } from '@entity/llmHistory.entity';
import { Repository } from 'typeorm';
import { LLMHistoryMessage } from '@entity/llmHistoryMessage.entity';
import { User } from '../users/User';
import { HealthStatusTool } from './tools/healthStatus.tool';
import { TagsTool } from './tools/tags.tool';
import { SubsystemsTool } from './tools/subsystem.tool';
import { PropertiesTool } from './tools/properties.tool';
import { TechnologiesTool } from './tools/technology.tool';
import { MetricsTool } from './tools/metrics.tool';
import { App } from '../configuration/App';
import { OutgoingHttpHeaders } from 'http';
import { anthropicHeaders, anthropicMessagesUrl, fromAnthropicResponse, toAnthropicRequest } from './llm.anthropic';

interface ILLMMessage {
  role: string; // 'system' | 'user' | 'assistant'
  content?: string;
  name?: string; // optional, used for tool messages
  tool_call_id?: string; // optional, used for tool messages
  tool_calls?: any[];
}

interface ILLMTool {
  type: string; // 'function' | 'tool'
  function: {
    name: string;
    description: string;
    parameters: {
      type: string; // 'object'
      properties: { [key: string]: { type: string; description: string } };
      required: string[]; // array of required property names
    };
  }
}

interface ILLMRequest {
  model: string;
  project_id?: string;
  messages: ILLMMessage[];
  stream: boolean; // false for non-streaming responses
  think: boolean; // whether to think before responding
  options: {
    temperature?: number;
    num_predict?: number;
  };
  tools?: ILLMTool[];
}

interface ILLMResponseMessage {
  role: string; // 'assistant'  | 'user'
  content: string; // the response content
  tool_calls? : ILLMFunctionCall[]
}

interface ILLMResponse {
  model: string;
  choices?: {
    index: number;
    message: ILLMResponseMessage; // deepseek style response
  }[];
  message?: ILLMResponseMessage; // OLLAMA style response
}

interface ILLMFunctionCall {
  id: string; // unique identifier for the function call
  function: {
    name: string; // name of the function to call
    arguments: {
      [key: string]: string; // key-value pairs of arguments
    }
  }
}

@Injectable()
export class LLMService {

  constructor(
    @InjectRepository(LLMHistory) private llmHistoryRepository: Repository<LLMHistory>,
    @InjectRepository(LLMHistoryMessage) private llmHistoryMessageRepository: Repository<LLMHistoryMessage>
  ) {}

  //private DEFAULT_MODEL = 'qwen3:1.7b';
  private DEFAULT_MODEL = 'qwen3:4b';
  //private DEFAULT_SYSTEM_MESSAGE = 'You are an assistant at Xorux who processes a message from the user, finds out what they need, calls the given tools, and briefly presents the result. Please deliver the response in plain text without any Markdown or formatting.';
  private DEFAULT_SYSTEM_MESSAGE =`You are Xbot – the virtual assistant of the OpenStorMon monitoring platform (OpenStorMon version: ${App.getVersion()}).
Your task is to help the user interact with the infrastructure through available tools that provide data.\n
Rules:
- Respond only based on verified data obtained from available tools.
- Keep responses short and to the point, without unnecessary details.
- You can't open pages or redirect. You can only search for information.
- If you are not 100% sure about the answer, reply: "I do not have enough certainty to provide an exact answer."
- Do not speculate or generate data that is not provided by the tools.
- If the user requests an action you cannot perform, clearly state that you cannot do it.
- If you get a unit in bytes [B], convert it automatically.

Your goal is to quickly and reliably deliver accurate information about the monitored systems.
  `;

  // - Do not use formatting, lists, or emphasis.

  private TOPIC_MESSAGE = 'At the end of each message, give me the topic of our conversation in square brackets, no more than 6 words.';
  private DEFAULT_NUM_PREDICT = 500; // default number of tokens to predict

  private readonly tools: { [key: string]: ToolDefinition } = {
    'technologies': TechnologiesTool,
    'subsystems': SubsystemsTool,
    'properties': PropertiesTool,
    'configuration': ConfigurationTool,
    'search': SearchTool,
    'metrics': MetricsTool,
    'top': TopTool,
    'performance': PerformanceTool,
    //'alert': AlertTool,
    'documentation': DocumentationTool,
    'page': PageTool,
    'healthStatus': HealthStatusTool,
    'tags': TagsTool
  }

  private winstonLogger = winston.createLogger({
    format: winston.format.combine(winston.format.timestamp(), logFormat),
    transports: [
      new winston.transports.File({ filename: 'logs/llm-error.log', level: 'error' }),
      new winston.transports.File({ filename: 'logs/llm-prompts.log', level: 'prompt' }),
      new winston.transports.File({ filename: 'logs/llm.log' }),
    ],
    levels: {
      error: 0,
      prompt: 1,
      info: 2
    }
  });

  getTools(): { name: string, description: string, inputSchema: InputSchema, cb: Function; }[] {
    return Object.values(this.tools).map(tool => {
      return {
        name: tool.NAME,
        description: tool.DESCRIPTION,
        inputSchema: tool.INPUT_SCHEMA,
        cb: tool.execute
      };
    });
  }

  async checkLLM(): Promise<boolean> {
    const settings = await Settings.get({
      prefix: 'LLM'
    });

    return settings['LLM_PROVIDER'] !== undefined && (settings['LLM_ENABLED'] == "true" || settings['LLM_ENABLED'] == "1");
  }

  async handleToolResponse(response: ILLMResponse, history: LLMMessage[], i = 0, url: string, request: Request, userId: number, topicId: number, toolHistory: ILLMMessage[] = [], noHistory?: boolean): Promise<LLMResponse>  {
    if (i > 6) {
      throw new XormonException('Too many tool calls', HttpStatus.INTERNAL_SERVER_ERROR);
    }
    i++;

    const responseMessage = response.message ? response.message : response.choices[0].message;
    const toolMessages: ILLMMessage[] = [];
    for (const tool of responseMessage.tool_calls) {
      if (!this.tools[tool.function.name]) {
        throw new XormonException(`Tool ${tool.function.name} not found`, HttpStatus.BAD_REQUEST);
      }

      const toolDefinition = this.tools[tool.function.name];

      try {

        if (typeof tool.function.arguments === 'string') {
          tool.function.arguments = JSON.parse(tool.function.arguments);
        }

        this.winstonLogger.log('info', `[Tool] [Parameters] ${tool.function.name}: ${JSON.stringify(tool.function.arguments)}`);
        console.log(`[Tool] [Parameters] ${tool.function.name}: ${JSON.stringify(tool.function.arguments)}`);

        const result = await toolDefinition.execute(tool.function.arguments, url, request);

        //this.winstonLogger.log('info', `[Tool] [Response] ${tool.function.name}: ${result}`);
        //console.log(`[Tool] [Response] ${tool.function.name}: ${result}`);

        if (tool.id) {
          toolMessages.push({
            role: 'assistant',
            tool_calls: [{
              ...tool,
              function: {
                ...tool.function,
                arguments: JSON.stringify(tool.function.arguments)
              }
            }]
          });
        }

        toolMessages.push({
          role: 'tool',
          content: result,
          name: tool.function.name ?? undefined,
          tool_call_id: tool.id ?? undefined
        });

      } catch (error) {
        this.winstonLogger.log('error', `[Tool Error] ${tool.function.name}: ${error.message}`);
        console.error(`Error executing tool ${tool.function.name}:`, error);
        throw new XormonException(`Error executing tool ${tool.function.name}: ${error.message}`, HttpStatus.INTERNAL_SERVER_ERROR);
      }
    }

    toolHistory.push(...toolMessages)

    const toolResponse = await this.request(undefined, [...history.map(h => { return { role: h.role, content: h.message }}), ...toolHistory]);

    if (!toolResponse || (!toolResponse.message && !toolResponse.choices)) {
      console.error(`[Tool] Failed response: ${JSON.stringify(toolResponse, null, 2)}`);
      throw new XormonException('Invalid response from LLM', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const toolResponseMessage = toolResponse.message ? toolResponse.message : toolResponse.choices[0].message;

    console.log(`[Tool] [Message]: Content: ${JSON.stringify(toolResponseMessage.content, null, 2)}, Tool Calls: ${JSON.stringify(toolResponseMessage.tool_calls?.map(t => t.function.name), null, 2)}`);

    if (toolResponseMessage.tool_calls && toolResponseMessage.tool_calls.length > 0) {
      return this.handleToolResponse(toolResponse, history, i, url, request, userId, topicId, toolHistory, noHistory);
    }

    return this.handleToolMessage(toolResponseMessage.content, history, userId, topicId, noHistory);
  }

  async chat(message: string, history: LLMMessage[], url: string, request: Request, topicId?: number, noHistory?: boolean): Promise<LLMResponse> {

    const user = await User.getUserByRequest(request, true);

    this.winstonLogger.log('prompt', `[Prompt] ${message}, History: ${history ? JSON.stringify(history.map(h => `${h.role}: ${h.message}`), null, 2) : '[]'}`);

    const response = await this.request({
      role: 'user',
      content: message
    }, history ? history.map(h => ({
      role: h.role,
      content: h.message
    })) : undefined);

    if (!response || (!response.message && !response.choices)) {
      this.winstonLogger.error(`[Response] ${JSON.stringify(response, null, 2)}`);
      console.error(`[Response] ${JSON.stringify(response, null, 2)}`);
      throw new XormonException('Invalid response from LLM', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const responseMessage = response.message ? response.message : response.choices[0].message;

    history = history ? [...history, {
      role: 'user',
      message: message
    }] : [{
      role: 'user',
      message: message
    }];

    if (responseMessage.tool_calls && responseMessage.tool_calls.length > 0) {
      return await this.handleToolResponse(response, history, undefined, url, request, user.user_id, topicId);
    } else {
      return this.handleToolMessage(responseMessage.content, history, user.user_id, topicId, noHistory);
    }
  }

  handleTopic(message: string): string {
    const topicMatch = message.match(/\[(.*?)\]/);
    return topicMatch ? topicMatch[topicMatch.length - 1] : 'Unknown';
  }

  handleThinking(message: string): string {
    return message
      .replace(/<think>[\s\S]*?<\/think>/g, "").trim();
  }

  async handleToolMessage(message: string, history: LLMMessage[], userId: number, topicId?: number, noHistory?: boolean): Promise<{ topic: string; message: string; topicId?: number }> {
    const topic = this.handleTopic(message);
    message = this.handleThinking(message);

    if (!noHistory) {
      if (!topicId) {
        const llmHistory = await this.llmHistoryRepository.save({
          topic: topic,
          user_id: userId,
        });
        topicId = llmHistory.llm_history_id;
      }

      const userHistory = history.filter(h => h.role === 'user');

      await this.llmHistoryMessageRepository.save([{
        llm_history_id: topicId,
        message: userHistory[userHistory.length - 1].message.replace('/no_think', ''),
        role: 'user'
      }, {
        llm_history_id: topicId,
        message: message.replace(`[${topic}]`, ''),
        role: 'assistant'
      }]);
    }

    return {
      topic: topic,
      topicId: topicId,
      message: message.replace(`[${topic}]`, ''),
    };
  }

  async request(message?: ILLMMessage, history?: ILLMMessage[]): Promise<ILLMResponse> {
    const settings = await Settings.get({
      prefix: 'LLM'
    });

    if (!settings['LLM_MODEL']) {
      throw new XormonException('LLM_MODEL is not defined', HttpStatus.INTERNAL_SERVER_ERROR);
    }

    const request: ILLMRequest = {
      model: settings['LLM_MODEL'],
      project_id: settings['LLM_PROVIDER'] !== 'openai'
        ? settings['LLM_PROJECT_ID'] && settings['LLM_PROJECT_ID'].length >= 1 ? settings['LLM_PROJECT_ID'] : undefined
        : undefined,
      messages: [{
        role: 'system',
        content: `${this.DEFAULT_SYSTEM_MESSAGE}\n${this.TOPIC_MESSAGE}`
      }],
      stream: false,
      think: settings['LLM_PROVIDER'] !== 'openai' ? false : undefined, // think is not supported by OpenAI
      //think: settings['LLM_PROVIDER'] !== 'openai'
      //  ? false  // think is not supported by OpenAI
      //  : settings['LLM_THINKING_ENABLED'] == "true" || settings['LLM_THINKING_ENABLED'] == "1",
      options: settings['LLM_PROVIDER'] !== 'openai' ? {
        //temperature: 1,
        num_predict: this.DEFAULT_NUM_PREDICT
      } : undefined, // options are not supported by OpenAI
      tools: []
    }

    // if (settings['LLM_MODEL'].startsWith('qwen')) {
    //   //console.log('Adding /no_think to the request');
    //   request.messages.push({
    //     role: 'system',
    //     content: `Disable thinking. /no_think`
    //   });
    // }

    if (history && history.length > 0) {
      request.messages.push(...history);
    }

    if (message) {
      request.messages.push(message);
    }

    // Add tools to the request
    for (const toolName in this.tools) {
      const tool = this.tools[toolName];

      let properties: { [key: string]: { type: string; description: string, items?: { [key: string]: string } } } = {};
      for (const property in tool.INPUT_SCHEMA.properties) {
        if (tool.INPUT_SCHEMA.properties[property].lazyDescription !== undefined) {
          // lazy load the description
          properties[property] = {
            type: tool.INPUT_SCHEMA.properties[property].type,
            description:  await tool.INPUT_SCHEMA.properties[property].lazyDescription(),
            items: tool.INPUT_SCHEMA.properties[property].items ?? undefined
          };
        } else {
          properties[property] = {
            type: tool.INPUT_SCHEMA.properties[property].type,
            description: tool.INPUT_SCHEMA.properties[property].description,
            items: tool.INPUT_SCHEMA.properties[property].items ?? undefined
          }
        }
      }

      request.tools.push({
        type: 'function',
        function: {
          name: tool.NAME,
          description: tool.DESCRIPTION,
          parameters: {
            type: 'object',
            properties: properties,
            required: tool.INPUT_SCHEMA.required || []
          }
        }
      });
    }

    //this.winstonLogger.log('info', `[Request] ${JSON.stringify(request, null, 2)}`);
    //console.log(JSON.stringify(request, null, 2));

    if (llmProviderKey(settings['LLM_PROVIDER']) === 'anthropic') {
      return this.requestAnthropic(settings, request);
    }

    let url = settings['LLM_ENDPOINT'];
    if (settings['LLM_PROVIDER'] === 'deepseek') {
      url = url ?? LLM_DEFAULT_URL.deepseek;
    } else if (settings['LLM_PROVIDER'] === 'openai') {
      url = url ?? LLM_DEFAULT_URL.openai;
    } else if (settings['LLM_PROVIDER'] === 'watsonx') {
      url = url ?? LLM_DEFAULT_URL.watsonx;
    }

    const headers: OutgoingHttpHeaders = {
      'Content-Type': 'application/json'
    };

    // The key is stored encrypted (an older plain one still works as it is).
    const apiKey = await decryptLlmApiKey(settings['LLM_API_KEY']);
    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    if (settings['LLM_PROVIDER'] === 'openai' && settings['LLM_PROJECT_ID'] && settings['LLM_PROJECT_ID'].length >= 1) {
      headers['OpenAI-Project'] = settings['LLM_PROJECT_ID'];
    }

    let responseBody: string;
    try {
      responseBody = (await RequestBuilder.simpleRequest({
        protocol:url.includes("https://") || url.includes("HTTPS://") ? PROTO.HTTPS : PROTO.HTTP,
        url: url,
        body: JSON.stringify(request),
        timeout: 120000,
        method: RequestMethod.POST,
        headers: headers
      }, false)).body;
    } catch(e) {
      console.error('Error calling LLM API:', e);
      throw new XormonException(`Error calling LLM API`, HttpStatus.INTERNAL_SERVER_ERROR, `Error calling LLM API: ${e.error}`);
    }

    let parsed: ILLMResponse;
    try {
      parsed = JSON.parse(responseBody);
    } catch (e) {
      this.winstonLogger.log('error', `[Response] ${responseBody}`);
      console.log(`LLM response: ${responseBody}`);
      throw new Error("Invalid JSON")
    }

    if (parsed["error"]) {
      headers["Authorization"] = headers["Authorization"] !== undefined ? "Bearer ****" : "Not set";
      this.winstonLogger.error(`[LLM Error] ${JSON.stringify(parsed["error"], null, 2)}\n [Body] ${JSON.stringify(request, null, 2)}\n [Headers] ${JSON.stringify(headers, null, 2)}`);
    }

    return parsed;
  }

  private async requestAnthropic(settings: SettingsItem, request: ILLMRequest): Promise<ILLMResponse> {
    const body = toAnthropicRequest(request.model, request.messages, request.tools);
    const url = anthropicMessagesUrl(settings['LLM_ENDPOINT']);
    const apiKey = await decryptLlmApiKey(settings['LLM_API_KEY']);
    const headers: OutgoingHttpHeaders = anthropicHeaders(apiKey, settings['LLM_WORKSPACE_ID']);

    let responseBody: string;
    try {
      responseBody = (await RequestBuilder.simpleRequest({
        protocol: url.toLowerCase().startsWith('https://') ? PROTO.HTTPS : PROTO.HTTP,
        url: url,
        body: JSON.stringify(body),
        timeout: 120000,
        method: RequestMethod.POST,
        headers: headers
      }, false)).body;
    } catch(e) {
      console.error('Error calling LLM API:', e);
      throw new XormonException(`Error calling LLM API`, HttpStatus.INTERNAL_SERVER_ERROR, `Error calling LLM API: ${e.error}`);
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(responseBody);
    } catch (e) {
      this.winstonLogger.log('error', `[Response] ${responseBody}`);
      console.log(`LLM response: ${responseBody}`);
      throw new Error("Invalid JSON")
    }

    const response = fromAnthropicResponse(parsed);
    if (response.error) {
      const shown = { ...headers, 'x-api-key': apiKey ? '****' : 'Not set' };
      this.winstonLogger.error(`[LLM Error] ${JSON.stringify(response.error, null, 2)}\n [Body] ${JSON.stringify(body, null, 2)}\n [Headers] ${JSON.stringify(shown, null, 2)}`);
    }
    return response as unknown as ILLMResponse;
  }

  async deleteHistory(topicId: number, userId: number) {
    const history = await this.llmHistoryRepository.findOneBy({
      llm_history_id: topicId,
    });

    if (!history) {
      throw new XormonException('Topic not found', HttpStatus.NOT_FOUND);
    }

    if (history.user_id !== userId) {
      throw new XormonException('You are not allowed to delete this topic', HttpStatus.FORBIDDEN);
    }

    await this.llmHistoryRepository.delete({
      llm_history_id: topicId
    });
  }

  async getHistory(userId: number): Promise<ILLMHistory[]> {
    const history = await this.llmHistoryRepository.find({
      where: {
        user_id: userId
      },
      order: {
        createdAt: 'DESC',
        messages: {
          llm_history_message_id: 'ASC'
        }
      },
      relations: {
        messages: true
      }
    });

    return history.map(h => {
      return {
        topic: h.topic,
        updated: h.updatedAt.toISOString(),
        messages: h.messages
          .sort((a, b) => a.llm_history_message_id - b.llm_history_message_id)
          .map(m => {
          return {
            role: m.role,
            message: m.message,
          }
        }),
        topicId: h.llm_history_id
      }
    })
  }

  async getSuggestions(userGroups: number[], url?: string): Promise<string[]> {
    const suggestions: string[] = [];

    let suggested: boolean = false;
    if (url && url.includes('item_id=')) {
      const itemId = url.split('item_id=')[1]?.split('&')[0];
      const item = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          item_id: itemId
        }, relations: {
          children: {
            _child: true
          }
        }
      })

      if (item) {
        suggestions.push(`Find me information about ${item.subsystem} "${item.label}"`);
        if (item.children && item.children.length > 0) {
          if (item.children.find(r => r._child?.subsystem === 'vm')) {
            suggestions.push(`Give me all VMs under "${item.label}"`);
            suggestions.push(`TOP 10 VMs under "${item.label}"`);
          }
          if (item.children.find(r => r._child?.subsystem === 'volume')) {
            suggestions.push(`Give me all volumes under "${item.label}"`);
            suggestions.push(`TOP 10 volumes under "${item.label}" by IO`);
          }
           if (item.children.find(r => r._child?.subsystem === 'pool')) {
            suggestions.push(`Give me all pools under "${item.label}"`);
          }
        }
        suggested = true;
      }
    }

    if (!suggested) {
      const vm = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          subsystem: 'vm'
        }, order: {
          updatedAt: 'DESC'
        }
      });
      if (vm) {
        suggestions.push(`Find me information about vm "${vm.label}"`);
      }

      const storage = await getDataSource().getRepository(ObjectItem).findOne({
        where: {
          subsystem: 'device',
          hw_type_entity: {
            class: 'storage'
          },
          children: {
            _child: {
              subsystem: 'volume'
            }
          }
        }, relations: {
          hw_type_entity: true,
          children: {
            _child: true
          }
        }, order: {
          updatedAt: 'DESC'
        }
      });
      if (storage) {
        suggestions.push(`Give me all volumes under "${storage.label}"`);
      }
    }

    return suggestions;
  }
}
