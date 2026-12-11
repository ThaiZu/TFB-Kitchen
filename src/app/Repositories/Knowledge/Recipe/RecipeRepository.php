<?php

namespace App\Kitchen\app\Repositories\Knowledge\Recipe;


use App\Kitchen\app\Models\Knowledge\Recipe\RecipeModel;
use App\Kitchen\core\Http\ApiClient;

class RecipeRepository
{
    public function __construct(
        private ApiClient $apiClient
    )
    {
    }

    /**
     * The sub-recipes, as the Panel lists them (OpenAPI: GET /subrecipes, items {id, name}), sorted by name.
     * A failed or malformed answer throws, so the page says « try again » instead of showing an empty list.
     *
     * @return list<RecipeModel>
     */
    public function getAll($langCode = "pl"): array
    {
        $queryStr = "?" . http_build_query([
            'lang_code' => $langCode
        ]);

        $response = $this->apiClient->get("/subrecipes$queryStr");
        $items = $response['data'] ?? null;
        if (($response['success'] ?? false) !== true || !is_array($items)) {
            throw new \RuntimeException('SUBRECIPE_LIST_UNAVAILABLE', (int)($response['code'] ?? 503));
        }

        $recipes = [];
        foreach ($items as $item) {
            if (!is_array($item) || (int)($item['id'] ?? 0) <= 0 || trim((string)($item['name'] ?? '')) === '') continue;
            $recipes[] = new RecipeModel(['id' => (int)$item['id'], 'name' => trim((string)$item['name']), 'is_subrecipe' => 1]);
        }
        usort($recipes, fn($a, $b) => strcoll(mb_strtolower($a->getName()), mb_strtolower($b->getName())));
        return $recipes;
    }

}
