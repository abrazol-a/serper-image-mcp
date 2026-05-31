#!/usr/bin/env node

const { Server } = require("@modelcontextprotocol/sdk/server/index.js");
const { StdioServerTransport } = require("@modelcontextprotocol/sdk/server/stdio.js");
const { CallToolRequestSchema, ListToolsRequestSchema, McpError, ErrorCode } = require("@modelcontextprotocol/sdk/types.js");

class SerperImageMCPServer {
  constructor() {
    this.apiKey = process.env.SERPER_API_KEY;
    if (!this.apiKey) {
      throw new Error("SERPER_API_KEY environment variable is required");
    }

    this.server = new Server(
      {
        name: "serper-image-mcp",
        version: "1.0.0"
      },
      {
        capabilities: {
          tools: {}
        }
      }
    );

    this.setupToolHandlers();
  }

  setupToolHandlers() {
    this.server.setRequestHandler(ListToolsRequestSchema, async () => ({
      tools: [
        {
          name: "search_images",
          description: "Search for images using Serper API (dedicated /images endpoint)",
          inputSchema: {
            type: "object",
            properties: {
              query: {
                type: "string",
                description: "The image search query"
              },
              num: {
                type: "number",
                description: "Number of results to return (1-100, default: 10)",
                default: 10
              }
            },
            required: ["query"]
          }
        }
      ]
    }));

    this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
      if (request.params.name !== "search_images") {
        throw new McpError(ErrorCode.MethodNotFound, `Unknown tool: ${request.params.name}`);
      }

      const { query, num = 10 } = request.params.arguments;

      if (!query || typeof query !== "string" || query.trim() === "") {
        throw new McpError(ErrorCode.InvalidParams, "Query parameter is required and must be a non-empty string");
      }

      try {
        const response = await fetch('https://google.serper.dev/images', {
          method: 'POST',
          headers: {
            'X-API-KEY': this.apiKey,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({ q: query.trim(), num: Math.min(num, 100) })
        });

        if (!response.ok) {
          const errorText = await response.text();
          throw new Error(`Serper API error (${response.status}): ${errorText}`);
        }

        const data = await response.json();
        const images = data.images || [];

        const result = images.slice(0, num).map((img, i) => ({
          index: i + 1,
          title: img.title || '',
          imageUrl: img.imageUrl || '',
          source: img.source || '',
          link: img.link || ''
        }));

        return {
          content: [{
            type: "text",
            text: JSON.stringify({ query: query.trim(), results: result }, null, 2)
          }]
        };
      } catch (error) {
        throw new McpError(ErrorCode.InternalError, `Image search failed: ${error.message}`);
      }
    });
  }

  async run() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error("serper-image-mcp server running on stdio");
  }
}

if (require.main === module) {
  try {
    const server = new SerperImageMCPServer();
    server.run().catch((error) => {
      console.error("Failed to start server:", error);
      process.exit(1);
    });
  } catch (error) {
    console.error("Error:", error.message);
    process.exit(1);
  }
}

module.exports = { SerperImageMCPServer };
