// Static AI provider presets (22 services) + the Mistral catalog.
// Converted from the legacy PHP aiProviderPresets() / aiMistralCatalog()
// (scraper4 v10.778) — used by the ai_add_preset / ai_add_mistral actions.

export const AI_PROVIDER_PRESETS = {
  "openrouter": {
    "id": "openrouter",
    "name": "OpenRouter",
    "vendor": "openrouter",
    "url": "https://openrouter.ai/api/v1/chat/completions",
    "dialect": "openrouter",
    "models": [
      {
        "id": "deepseek/deepseek-chat-v3.1:free",
        "name": "DeepSeek V3.1 (Free)",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "meta-llama/llama-3.3-70b-instruct:free",
        "name": "Llama 3.3 70B (Free)",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "groq": {
    "id": "groq",
    "name": "Groq",
    "vendor": "groq",
    "url": "https://api.groq.com/openai/v1/chat/completions",
    "dialect": "groq",
    "models": [
      {
        "id": "llama-3.3-70b-versatile",
        "name": "Llama 3.3 70B Versatile",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "llama-3.1-8b-instant",
        "name": "Llama 3.1 8B Instant",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "openai/gpt-oss-120b",
        "name": "GPT-OSS 120B",
        "free": true,
        "toolCalling": true,
        "reasoning": true
      }
    ]
  },
  "gemini": {
    "id": "gemini",
    "name": "Google AI Studio / Gemini",
    "vendor": "gemini",
    "url": "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    "dialect": "gemini",
    "models": [
      {
        "id": "gemini-2.5-flash",
        "name": "Gemini 2.5 Flash",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "gemini-2.5-flash-lite",
        "name": "Gemini 2.5 Flash Lite",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "gemini-2.0-flash",
        "name": "Gemini 2.0 Flash",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "anthropic": {
    "id": "anthropic",
    "name": "Anthropic Claude",
    "vendor": "anthropic",
    "url": "https://api.anthropic.com/v1/messages",
    "dialect": "anthropic",
    "models": [
      {
        "id": "claude-sonnet-4-5",
        "name": "Claude Sonnet 4.5",
        "toolCalling": true
      },
      {
        "id": "claude-haiku-4-5",
        "name": "Claude Haiku 4.5",
        "toolCalling": true
      }
    ]
  },
  "mistral": {
    "id": "mistral",
    "name": "Mistral AI",
    "vendor": "mistral",
    "url": "https://api.mistral.ai/v1/chat/completions",
    "dialect": "mistral",
    "models": [
      {
        "id": "mistral-small-latest",
        "name": "Mistral Small (Latest)",
        "toolCalling": true,
        "reasoning": true
      },
      {
        "id": "ministral-8b-latest",
        "name": "Ministral 8B (Latest)",
        "toolCalling": true
      }
    ]
  },
  "cohere": {
    "id": "cohere",
    "name": "Cohere",
    "vendor": "cohere",
    "url": "https://api.cohere.com/compatibility/v1/chat/completions",
    "dialect": "cohere",
    "models": [
      {
        "id": "command-a-03-2025",
        "name": "Command A (03-2025)",
        "toolCalling": true
      },
      {
        "id": "command-r-plus-08-2024",
        "name": "Command R+ (08-2024)",
        "toolCalling": true
      },
      {
        "id": "c4ai-aya-expanse-32b",
        "name": "Aya Expanse 32B",
        "toolCalling": true
      }
    ]
  },
  "together": {
    "id": "together",
    "name": "Together AI",
    "vendor": "together",
    "url": "https://api.together.xyz/v1/chat/completions",
    "dialect": "together",
    "models": [
      {
        "id": "Prism-ML/Ternary-Bonsai-27B",
        "name": "Ternary Bonsai 27B",
        "free": true,
        "toolCalling": true,
        "reasoning": true
      }
    ]
  },
  "huggingface": {
    "id": "huggingface",
    "name": "Hugging Face Router",
    "vendor": "huggingface",
    "url": "https://router.huggingface.co/v1/chat/completions",
    "dialect": "huggingface",
    "models": [
      {
        "id": "Qwen/Qwen3-32B",
        "name": "Qwen3 32B",
        "toolCalling": true,
        "reasoning": true
      },
      {
        "id": "meta-llama/Llama-3.1-8B-Instruct",
        "name": "Llama 3.1 8B Instruct",
        "toolCalling": true
      }
    ]
  },
  "cerebras": {
    "id": "cerebras",
    "name": "Cerebras",
    "vendor": "cerebras",
    "url": "https://api.cerebras.ai/v1/chat/completions",
    "dialect": "cerebras",
    "models": [
      {
        "id": "gpt-oss-120b",
        "name": "GPT-OSS 120B",
        "free": true,
        "toolCalling": true,
        "reasoning": true
      },
      {
        "id": "qwen-3-32b",
        "name": "Qwen3 32B",
        "free": true,
        "toolCalling": true,
        "reasoning": true
      },
      {
        "id": "llama-3.3-70b",
        "name": "Llama 3.3 70B",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "deepseek": {
    "id": "deepseek",
    "name": "DeepSeek",
    "vendor": "deepseek",
    "url": "https://api.deepseek.com/chat/completions",
    "dialect": "deepseek",
    "models": [
      {
        "id": "deepseek-chat",
        "name": "DeepSeek V3 Chat",
        "toolCalling": true
      },
      {
        "id": "deepseek-reasoner",
        "name": "DeepSeek R1 Reasoner",
        "reasoning": true
      }
    ]
  },
  "openai": {
    "id": "openai",
    "name": "OpenAI",
    "vendor": "openai",
    "url": "https://api.openai.com/v1/chat/completions",
    "dialect": "openai",
    "models": [
      {
        "id": "gpt-4o-mini",
        "name": "GPT-4o mini",
        "toolCalling": true
      },
      {
        "id": "gpt-4.1-mini",
        "name": "GPT-4.1 mini",
        "toolCalling": true
      }
    ]
  },
  "xai": {
    "id": "xai",
    "name": "xAI Grok",
    "vendor": "xai",
    "url": "https://api.x.ai/v1/chat/completions",
    "dialect": "xai",
    "models": [
      {
        "id": "grok-3-mini",
        "name": "Grok 3 Mini",
        "toolCalling": true,
        "reasoning": true
      }
    ]
  },
  "github": {
    "id": "github",
    "name": "GitHub Models",
    "vendor": "github",
    "url": "https://models.inference.ai.azure.com/chat/completions",
    "dialect": "github",
    "models": [
      {
        "id": "gpt-4o-mini",
        "name": "GPT-4o mini",
        "free": true,
        "toolCalling": true
      },
      {
        "id": "gpt-4.1-mini",
        "name": "GPT-4.1 mini",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "nvidia": {
    "id": "nvidia",
    "name": "NVIDIA NIM",
    "vendor": "nvidia",
    "url": "https://integrate.api.nvidia.com/v1/chat/completions",
    "dialect": "nvidia",
    "models": [
      {
        "id": "meta/llama-3.3-70b-instruct",
        "name": "Llama 3.3 70B",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "fireworks": {
    "id": "fireworks",
    "name": "Fireworks AI",
    "vendor": "fireworks",
    "url": "https://api.fireworks.ai/inference/v1/chat/completions",
    "dialect": "fireworks",
    "models": [
      {
        "id": "accounts/fireworks/models/llama-v3p3-70b-instruct",
        "name": "Llama 3.3 70B",
        "toolCalling": true
      }
    ]
  },
  "perplexity": {
    "id": "perplexity",
    "name": "Perplexity",
    "vendor": "perplexity",
    "url": "https://api.perplexity.ai/chat/completions",
    "dialect": "perplexity",
    "models": [
      {
        "id": "sonar",
        "name": "Sonar",
        "toolCalling": false
      }
    ]
  },
  "sambanova": {
    "id": "sambanova",
    "name": "SambaNova",
    "vendor": "sambanova",
    "url": "https://api.sambanova.ai/v1/chat/completions",
    "dialect": "sambanova",
    "models": [
      {
        "id": "Meta-Llama-3.3-70B-Instruct",
        "name": "Llama 3.3 70B",
        "free": true,
        "toolCalling": true
      }
    ]
  },
  "opencode": {
    "id": "opencode",
    "name": "OpenCode Zen",
    "vendor": "opencode",
    "url": "https://opencode.ai/zen/v1/chat/completions",
    "dialect": "opencode",
    "models": [
      {
        "id": "hy3-free",
        "name": "Hy3 Free",
        "free": true,
        "toolCalling": true,
        "reasoning": true
      }
    ]
  },
  "llm7": {
    "id": "llm7",
    "name": "LLM7.io",
    "vendor": "llm7",
    "url": "https://api.llm7.io/v1/chat/completions",
    "dialect": "llm7",
    "models": [
      {
        "id": "mistral-Nemo-Instruct-2407",
        "name": "Mistral Nemo 2407",
        "free": true
      }
    ]
  },
  "ollama_cloud": {
    "id": "ollama_cloud",
    "name": "Ollama Cloud",
    "vendor": "ollama-cloud",
    "url": "https://ollama.com/v1/chat/completions",
    "dialect": "ollama_cloud",
    "models": [
      {
        "id": "gpt-oss:120b",
        "name": "GPT-OSS 120B",
        "toolCalling": true,
        "reasoning": true
      }
    ]
  },
  "ollama": {
    "id": "ollama",
    "name": "Ollama (Local)",
    "vendor": "ollama-models",
    "url": "http://127.0.0.1:11434/v1/chat/completions",
    "dialect": "ollama",
    "models": []
  },
  "pollinations": {
    "id": "pollinations",
    "name": "Pollinations AI (Free)",
    "vendor": "pollinations",
    "url": "https://text.pollinations.ai/openai",
    "dialect": "pollinations",
    "models": [
      {
        "id": "openai",
        "name": "Pollinations OpenAI (Free)",
        "free": true
      }
    ]
  }
};

export const AI_MISTRAL_CATALOG = {
  "id": "mistral",
  "name": "Mistral AI",
  "vendor": "mistral",
  "url": "https://api.mistral.ai/v1/chat/completions",
  "apiKey": "",
  "enabled": true,
  "models": [
    {
      "id": "mistral-large-latest",
      "name": "Mistral Large 3 (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "mistral-large-2512",
      "name": "Mistral Large 3 · v25.12",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "mistral-medium-latest",
      "name": "Mistral Medium 3.5 (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "mistral-medium-2604",
      "name": "Mistral Medium 3.5 · v26.04",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "mistral-small-latest",
      "name": "Mistral Small 4 (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": true,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "mistral-small-2603",
      "name": "Mistral Small 4 · v26.03",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": true,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-14b-latest",
      "name": "Ministral 3 14B (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": false,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-14b-2512",
      "name": "Ministral 3 14B · v25.12",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": false,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-8b-latest",
      "name": "Ministral 3 8B (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-8b-2512",
      "name": "Ministral 3 8B · v25.12",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-3b-latest",
      "name": "Ministral 3 3B (آخرین)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "ministral-3b-2512",
      "name": "Ministral 3 3B · v25.12",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": true,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "codestral-latest",
      "name": "Codestral (آخرین)",
      "maxInputTokens": 128000,
      "maxOutputTokens": 64000,
      "toolCalling": true,
      "vision": false,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "codestral-2508",
      "name": "Codestral · v25.08",
      "maxInputTokens": 128000,
      "maxOutputTokens": 64000,
      "toolCalling": true,
      "vision": false,
      "free": false,
      "reasoning": false,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "zai-glm-5-2",
      "name": "Z.ai GLM 5.2",
      "maxInputTokens": 1000000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": false,
      "free": false,
      "reasoning": true,
      "tested": false,
      "available": false,
      "rateLimited": false
    },
    {
      "id": "labs-leanstral-1-5",
      "name": "Leanstral 1.5 (آزمایشگاه، رایگان)",
      "maxInputTokens": 256000,
      "maxOutputTokens": 128000,
      "toolCalling": true,
      "vision": false,
      "free": true,
      "reasoning": true,
      "tested": false,
      "available": false,
      "rateLimited": false
    }
  ]
};
