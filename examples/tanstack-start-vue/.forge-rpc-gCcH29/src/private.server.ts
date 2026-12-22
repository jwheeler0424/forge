
      export const marker = "vue-handler-private:";
      export const format = (data: string) => {
        if (!data) throw new Error("vue-provider-private");
        return data + ":server";
      };
    