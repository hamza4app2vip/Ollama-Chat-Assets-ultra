export interface ParseResult {
  valid: boolean;
  action: string | null;
  model: string | null;
  normalizedModel: string | null;
  rawInput: string;
  validationErrors: string[];
}

const VALID_ACTIONS = ["run", "pull"];

export function parseOllamaCommand(input: string): ParseResult {
  const rawInput = input;
  const errors: string[] = [];

  const trimmed = input.trim();

  if (!trimmed) {
    return {
      valid: false,
      action: null,
      model: null,
      normalizedModel: null,
      rawInput,
      validationErrors: ["الإدخال فارغ"],
    };
  }

  const parts = trimmed.split(/\s+/);

  if (parts.length < 2) {
    return {
      valid: false,
      action: null,
      model: null,
      normalizedModel: null,
      rawInput,
      validationErrors: ["صيغة غير صالحة، استخدم: ollama run <model> أو ollama pull <model>"],
    };
  }

  const [command, actionRaw, modelRaw, ...extra] = parts;

  if (command.toLowerCase() !== "ollama") {
    return {
      valid: false,
      action: null,
      model: null,
      normalizedModel: null,
      rawInput,
      validationErrors: [`الأمر يجب أن يبدأ بـ 'ollama'، وجدت: '${command}'`],
    };
  }

  const action = actionRaw?.toLowerCase();

  if (!VALID_ACTIONS.includes(action)) {
    return {
      valid: false,
      action: null,
      model: null,
      normalizedModel: null,
      rawInput,
      validationErrors: [
        `أمر غير معروف: '${actionRaw}'. الأوامر المدعومة: run, pull`,
      ],
    };
  }

  if (!modelRaw) {
    errors.push(`يجب تحديد اسم النموذج. مثال: ollama ${action} llama3.2`);
    return {
      valid: false,
      action,
      model: null,
      normalizedModel: null,
      rawInput,
      validationErrors: errors,
    };
  }

  const modelName = modelRaw.trim();

  if (!/^[a-zA-Z0-9][a-zA-Z0-9._\-:/]*$/.test(modelName)) {
    errors.push(`اسم النموذج يحتوي على أحرف غير صالحة: '${modelName}'`);
    return {
      valid: false,
      action,
      model: modelName,
      normalizedModel: null,
      rawInput,
      validationErrors: errors,
    };
  }

  if (extra.length > 0) {
    errors.push(
      `تحذير: تم تجاهل المعاملات الإضافية: ${extra.join(" ")}`,
    );
  }

  const normalizedModel = modelName.toLowerCase();

  return {
    valid: true,
    action,
    model: modelName,
    normalizedModel,
    rawInput,
    validationErrors: errors,
  };
}
