<?php

namespace App\Kitchen\app\Models\Knowledge\Recipe;

use JsonSerializable;

class RecipeModel implements JsonSerializable
{
    private $id;
    private $name;
    private $is_subrecipe;
    private $yield_quantity;
    private $id_unit;
    private $unit_name;
    private $elements; // Array of RecipeIngredientModel or RecipeSubrecipeModel

    public function __construct($data)
    {
        $this->id = $data['id'] ?? null;
        $this->name = $data['name'] ?? null;
        $this->is_subrecipe = $data['is_subrecipe'] ?? 0;
        $this->yield_quantity = $data['yield_quantity'] ?? null;
        $this->id_unit = $data['id_unit'] ?? null;
        $this->unit_name = $data['unit_name'] ?? null;

        // Parse elements (ingredients and sub-recipes)
        $this->elements = [];
        if (isset($data['elements']) && is_array($data['elements'])) {
            foreach ($data['elements'] as $element) {
                if (isset($element['type'])) {
                    if ($element['type'] === 'ingredient') {
                        $this->elements[] = new RecipeIngredientModel($element);
                    } elseif ($element['type'] === 'sub-recipe') {
                        $this->elements[] = new RecipeSubrecipeModel($element);
                    }
                }
            }
        }
    }

    public function jsonSerialize(): mixed
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'is_subrecipe' => $this->is_subrecipe,
            'yield_quantity' => $this->yield_quantity,
            'id_unit' => $this->id_unit,
            'elements' => $this->elements
        ];
    }

    public function getId() { return $this->id; }
    public function getName() { return $this->name; }
    public function getIsSubrecipe() { return $this->is_subrecipe; }
    public function getYieldQuantity() { return $this->yield_quantity; }
    public function getIdUnit() { return $this->id_unit; }
    public function getUnitName() { return $this->unit_name; }
    public function getElements() { return $this->elements; }
    public function hasElements(): bool { return !empty($this->elements); }

    /**
     * Get all allergens from all ingredients, sub-recipes of sub-recipes included.
     */
    public function getAllAllergens(): array
    {
        $allergens = [];
        $walk = function (array $elements) use (&$walk, &$allergens) {
            foreach ($elements as $element) {
                if ($element instanceof RecipeIngredientModel) {
                    $allergens = array_merge($allergens, (array)$element->getAllergens());
                } elseif ($element instanceof RecipeSubrecipeModel) {
                    $walk($element->getElements());
                }
            }
        };
        $walk($this->elements);
        return array_values(array_unique($allergens));
    }
}

