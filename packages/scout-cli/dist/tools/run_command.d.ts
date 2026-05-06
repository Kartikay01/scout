export declare const definition: {
    name: string;
    description: string;
    input_schema: {
        type: "object";
        properties: {
            command: {
                type: string;
                description: string;
            };
            args: {
                type: string;
                items: {
                    type: string;
                };
                description: string;
            };
        };
        required: string[];
    };
};
export declare function execute(input: unknown): Promise<string>;
