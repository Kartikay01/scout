export declare const definition: {
    name: string;
    description: string;
    input_schema: {
        type: "object";
        properties: {
            pattern: {
                type: string;
                description: string;
            };
            directory: {
                type: string;
                description: string;
            };
        };
        required: string[];
    };
};
export declare function execute(input: unknown): Promise<string>;
