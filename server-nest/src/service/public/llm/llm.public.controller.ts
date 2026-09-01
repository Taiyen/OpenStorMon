import { Controller, HttpStatus, OnModuleInit, Post, Req, Res } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { LLMService } from "../../llm/llm.service";
import { Request } from 'express';
import { McpServer, ResourceTemplate } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { XormonException } from "../../../exception/xormon.exception";
import { Settings } from "../../configuration/Settings";
import { z } from 'zod';

@ApiTags('PublicLLM')
@Controller('api/public/v1/llm')
export class LLMPublicController implements OnModuleInit {
    constructor(private readonly llmService: LLMService) { }

    private mcpServer: McpServer;

    async onModuleInit() {
        const settings = await Settings.get({
            keys: ['LLM_MCP_ENABLED']
        });
        if (settings['LLM_MCP_ENABLED'] == 'true') {
            this.mcpServer = new McpServer({
                name: 'xormon-mcp-server',
                version: '1.0.0'
            });

            const tools = this.llmService.getTools();
            for (const tool of tools) {
                this.mcpServer.registerTool(
                    tool.name,
                    {
                        //title: tool.name,
                        description: tool.description,
                        inputSchema: this.transformToZodSchema(tool.inputSchema as any),
                        outputSchema: { output: z.string() }
                    },
                    async (extra) => {
                        return {
                            content: undefined,
                            structuredContent: { output: await tool.cb(extra.arguments, undefined, extra.request) }
                        };
                        //tool.cb(extra.arguments, undefined, extra.request);
                    },
                );
            }
        }
    }

    private transformToZodSchema(inputSchema: any): any {
        if (inputSchema.type === 'object') {
            const shape: any = {};
            for (const [key, value] of Object.entries(inputSchema.properties)) {
                shape[key] = this.transformToZodSchema(value);
            }
            let zodObject = z.object(shape);
            if (inputSchema.required) {
                const optionalKeys = Object.keys(shape).filter(key => !inputSchema.required.includes(key));
                const partialMap = optionalKeys.reduce((acc, k) => {
                    acc[k] = true;
                    return acc;
                }, {} as { [key: string]: true; });
                zodObject = zodObject.partial(partialMap);
            }
            return zodObject;
        } else if (inputSchema.type === 'string') {
            return z.string().describe(inputSchema.description || '');
        } else if (inputSchema.type === 'number') {
            return z.number().describe(inputSchema.description || '');
        } else if (inputSchema.type === 'boolean') {
            return z.boolean().describe(inputSchema.description || '');
        } else if (inputSchema.type === 'array') {
            return z.array(this.transformToZodSchema(inputSchema.items));
        }
        return z.any().describe(inputSchema.description || 'Unknown type');
    }

    @Post('mcp')
    async mcp(@Req() request: Request, @Res() response) {
        const settings = await Settings.get({
            keys: ['LLM_MCP_ENABLED']
        });

        if (settings['LLM_MCP_ENABLED'] != 'true') {
            throw new XormonException('MCP is not enabled', HttpStatus.BAD_REQUEST);
        }

        const transport = new StreamableHTTPServerTransport({
            sessionIdGenerator: undefined,
            enableJsonResponse: true
        });

        response.on('close', () => {
            transport.close();
        });

        await this.mcpServer.connect(transport);
        await transport.handleRequest(request, response, request.body);
    }
}